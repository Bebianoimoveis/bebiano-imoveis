"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { auth } from "@/lib/auth"
import { can } from "@/lib/permissions"
import { logActivity } from "@/lib/activity-log"
import { cloudinary } from "@/lib/cloudinary"
import { prisma } from "@/lib/prisma"
import type { Prisma, PropertyStatus } from "@/generated/prisma/client"
import { propertyFiltersSchema, propertyInputSchema } from "@/modules/property/schema"
import type { PropertyImageInput } from "@/modules/property/types"
import * as propertyRepository from "@/modules/property/repository"
import * as propertyService from "@/modules/property/service"
import * as notificationService from "@/modules/notification/service"
import { UserError } from "@/lib/user-error"
import { toCsvValue } from "@/lib/csv"
import { assertOwnFileUrl } from "@/lib/own-file"
import { serializeDecimals } from "@/lib/serialize"
import { brazilDateRange } from "@/lib/date"

const PAGE_SIZE = 20

async function requireSession() {
  const session = await auth()
  if (!session?.user) throw new UserError("Não autenticado.")
  return session
}

function revalidatePropertyPaths(slug?: string) {
  revalidatePath("/admin/imoveis")
  revalidatePath("/imoveis")
  // A home é estática por padrão (sem revalidate/dynamic) e mostra
  // "Imóveis em destaque" — sem isso, publicar/despublicar/destacar um
  // imóvel nunca aparecia lá até o próximo deploy.
  revalidatePath("/")
  revalidatePath("/comprar")
  if (slug) revalidatePath(`/imoveis/${slug}`)
}

type Session = Awaited<ReturnType<typeof requireSession>>

// Corretor vê o portfólio inteiro, mas só edita o que é dele: imóvel sob
// sua responsabilidade ou que ele mesmo cadastrou.
async function canEditProperty(
  session: Session,
  property: { realtorId: string | null; createdById: string }
): Promise<boolean> {
  if (!(await can(session.user, "property.edit"))) return false
  if (await can(session.user, "property.view.all")) return true
  if (property.createdById === session.user.id) return true
  return Boolean(session.user.realtorId) && property.realtorId === session.user.realtorId
}

async function assertCanEditProperty(session: Session, id: string) {
  const property = await propertyRepository.findPropertyOwnership(id)
  if (!property) throw new UserError("Imóvel não encontrado.")
  if (!(await canEditProperty(session, property))) {
    throw new UserError("Este imóvel é de outro corretor. Só o responsável ou um administrador pode alterar.")
  }
  return property
}

export async function createProperty(input: unknown) {
  const session = await requireSession()
  if (!(await can(session.user, "property.create"))) {
    throw new UserError("Sem permissão para cadastrar imóveis.")
  }

  const data = propertyInputSchema.parse(input)
  if (!(await can(session.user, "property.view.all"))) {
    data.realtorId = session.user.realtorId ?? undefined
  }
  const property = await propertyService.createDraftProperty(data, session.user.id)

  await logActivity({
    userId: session.user.id,
    action: "property.create",
    entityType: "Property",
    entityId: property.id,
    metadata: { code: property.code },
  })

  await notificationService.notifyNewProperty(
    { id: property.id, title: property.title, code: property.code },
    session.user.id
  )

  revalidatePropertyPaths()
  // Nunca retornar o objeto Prisma completo para um Client Component: campos
  // Decimal (price, condoFee...) não são serializáveis pelo React Server
  // Actions e quebram silenciosamente a promise no client (ex: router.push
  // após criar nunca executa). Devolver só o que o formulário precisa.
  return { id: property.id }
}

export async function updateProperty(id: string, input: unknown) {
  const session = await requireSession()
  if (!(await can(session.user, "property.edit"))) {
    throw new UserError("Sem permissão para editar imóveis.")
  }
  const current = await assertCanEditProperty(session, id)

  const data = propertyInputSchema.parse(input)
  // Só quem vê tudo troca o corretor responsável.
  if (!(await can(session.user, "property.view.all"))) {
    data.realtorId = current.realtorId ?? undefined
  }
  const property = await propertyService.updatePropertyDetails(id, data)

  await logActivity({
    userId: session.user.id,
    action: "property.edit",
    entityType: "Property",
    entityId: property.id,
  })

  revalidatePropertyPaths(property.slug)
  return { id: property.id }
}

function statusPermission(status: PropertyStatus): Parameters<typeof can>[1] {
  if (status === "PUBLISHED") return "property.publish"
  if (status === "ARCHIVED") return "property.delete"
  return "property.edit"
}

export async function changePropertyStatus(id: string, status: PropertyStatus) {
  const session = await requireSession()

  if (!(await can(session.user, statusPermission(status)))) {
    throw new UserError("Sem permissão para alterar o status deste imóvel.")
  }
  await assertCanEditProperty(session, id)

  const property = await propertyService.changePropertyStatus(id, status)

  await logActivity({
    userId: session.user.id,
    action: `property.status.${status.toLowerCase()}`,
    entityType: "Property",
    entityId: property.id,
  })

  revalidatePropertyPaths(property.slug)
}

export async function archiveProperty(id: string) {
  const session = await requireSession()
  if (!(await can(session.user, "property.delete"))) {
    throw new UserError("Sem permissão para arquivar imóveis.")
  }

  const property = await propertyService.archiveProperty(id)

  await logActivity({
    userId: session.user.id,
    action: "property.archive",
    entityType: "Property",
    entityId: property.id,
  })

  revalidatePropertyPaths()
}

export async function deleteProperty(id: string) {
  const session = await requireSession()
  if (!(await can(session.user, "property.delete"))) {
    throw new UserError("Sem permissão para excluir imóveis.")
  }

  await propertyService.deleteProperty(id)

  await logActivity({
    userId: session.user.id,
    action: "property.delete",
    entityType: "Property",
    entityId: id,
  })

  revalidatePropertyPaths()
}

export async function duplicateProperty(id: string) {
  const session = await requireSession()
  if (!(await can(session.user, "property.create"))) {
    throw new UserError("Sem permissão para cadastrar imóveis.")
  }

  const canViewAll = await can(session.user, "property.view.all")
  const source = await propertyRepository.findPropertyOwnership(id)
  if (!source || (source.isLaunch && !canViewAll)) throw new UserError("Imóvel não encontrado.")

  // A cópia de um imóvel de colega fica com quem duplicou.
  const duplicate = await propertyService.duplicateProperty(
    id,
    session.user.id,
    canViewAll ? undefined : session.user.realtorId
  )

  await logActivity({
    userId: session.user.id,
    action: "property.duplicate",
    entityType: "Property",
    entityId: duplicate.id,
    metadata: { sourceId: id },
  })

  revalidatePropertyPaths()
  return { id: duplicate.id }
}

export async function addPropertyImages(
  propertyId: string,
  images: PropertyImageInput[]
) {
  const session = await requireSession()
  if (!(await can(session.user, "property.edit"))) {
    throw new UserError("Sem permissão para editar imagens deste imóvel.")
  }
  await assertCanEditProperty(session, propertyId)
  for (const image of images) {
    assertOwnFileUrl(image.url)
    // O publicId é usado depois pra apagar o arquivo: tem que ser o da URL.
    if (!image.publicId.startsWith("bebiano-imoveis/properties/") || !image.url.includes(image.publicId)) {
      throw new UserError("Arquivo inválido. Envie a foto de novo.")
    }
  }

  const currentCount = await propertyRepository.countImages(propertyId)
  await propertyRepository.addPropertyImages(
    propertyId,
    images.map((image, index) => ({ ...image, order: currentCount + index }))
  )

  if (currentCount === 0 && images[0]) {
    const firstImage = await propertyRepository.findFirstImage(propertyId)
    if (firstImage) {
      await propertyRepository.setCoverImage(propertyId, firstImage.id)
    }
  }

  revalidatePropertyPaths()
}

export async function removePropertyImage(imageId: string) {
  const session = await requireSession()
  if (!(await can(session.user, "property.edit"))) {
    throw new UserError("Sem permissão para editar imagens deste imóvel.")
  }

  const image = await propertyRepository.findPropertyImage(imageId)
  if (!image) throw new UserError("Imagem não encontrada.")
  await assertCanEditProperty(session, image.propertyId)

  await propertyRepository.removePropertyImage(imageId)
  // Imóvel duplicado usa o mesmo arquivo do original: só apaga do
  // Cloudinary quando nenhum outro imóvel usa a foto.
  if ((await propertyRepository.countImagesByPublicId(image.publicId)) === 0) {
    await cloudinary.uploader.destroy(image.publicId).catch(() => {
      // Falha ao remover do Cloudinary não deve impedir a remoção no banco;
      // o arquivo órfão pode ser limpo depois via job de manutenção.
    })
  }

  revalidatePropertyPaths()
}

export async function setCoverImage(propertyId: string, imageId: string) {
  const session = await requireSession()
  if (!(await can(session.user, "property.edit"))) {
    throw new UserError("Sem permissão para editar imagens deste imóvel.")
  }

  await assertCanEditProperty(session, propertyId)
  const image = await propertyRepository.findPropertyImage(imageId)
  if (!image || image.propertyId !== propertyId) throw new UserError("Imagem não encontrada.")

  await propertyRepository.setCoverImage(propertyId, imageId)
  revalidatePropertyPaths()
}

export async function reorderPropertyImages(
  propertyId: string,
  orderedImageIds: string[]
) {
  const session = await requireSession()
  if (!(await can(session.user, "property.edit"))) {
    throw new UserError("Sem permissão para editar imagens deste imóvel.")
  }

  await assertCanEditProperty(session, propertyId)
  await propertyRepository.reorderPropertyImages(propertyId, orderedImageIds)
  revalidatePropertyPaths()
}

function buildCommonWhere(
  filters: ReturnType<typeof propertyFiltersSchema.parse>
): Prisma.PropertyWhereInput {
  return {
    purpose: filters.purpose,
    cityId: filters.cityId,
    neighborhoodId: filters.neighborhoodId,
    typeId: filters.typeId,
    featured: filters.featured,
    isLaunch: filters.isLaunch,
    acceptsFinancing: filters.acceptsFinancing,
    acceptsFgts: filters.acceptsFgts,
    furnished: filters.furnished,
    gatedCommunity: filters.gatedCommunity,
    pool: filters.pool,
    code: filters.code ? { contains: filters.code, mode: "insensitive" } : undefined,
    bedrooms: filters.bedrooms ? { gte: filters.bedrooms } : undefined,
    suites: filters.suites ? { gte: filters.suites } : undefined,
    bathrooms: filters.bathrooms ? { gte: filters.bathrooms } : undefined,
    parkingSpots: filters.parkingSpots ? { gte: filters.parkingSpots } : undefined,
    builtArea: filters.minArea ? { gte: filters.minArea } : undefined,
    price:
      filters.minPrice || filters.maxPrice
        ? { gte: filters.minPrice, lte: filters.maxPrice }
        : undefined,
    createdAt: brazilDateRange(filters.createdFrom, filters.createdTo),
    // Busca única casando título, código, cidade, bairro ou nome do
    // corretor — antes só olhava pra título.
    ...(filters.search
      ? {
          OR: [
            { title: { contains: filters.search, mode: "insensitive" } },
            { code: { contains: filters.search, mode: "insensitive" } },
            { city: { name: { contains: filters.search, mode: "insensitive" } } },
            { neighborhood: { name: { contains: filters.search, mode: "insensitive" } } },
            { realtor: { user: { name: { contains: filters.search, mode: "insensitive" } } } },
          ],
        }
      : {}),
  }
}

async function buildAdminScopedWhere(
  session: Awaited<ReturnType<typeof requireSession>>,
  filters: ReturnType<typeof propertyFiltersSchema.parse>
): Promise<Prisma.PropertyWhereInput> {
  const canViewAll = await can(session.user, "property.view.all")

  return {
    ...buildCommonWhere(filters),
    status: filters.status,
    realtorId: filters.realtorId,
    // Todo corretor vê o portfólio inteiro agora — só quem tem
    // property.view.all (admin/gestor) enxerga lançamentos (imóveis na
    // planta, ainda em construção). Pra quem não tem, a lista some de
    // vez, mesmo tentando filtrar por isLaunch=true.
    isLaunch: canViewAll ? filters.isLaunch : false,
  }
}

export async function listAdminProperties(rawFilters: unknown) {
  const session = await requireSession()
  const filters = propertyFiltersSchema.parse(rawFilters ?? {})
  const where = await buildAdminScopedWhere(session, filters)

  const { items, total } = await propertyRepository.listProperties({
    where,
    skip: (filters.page - 1) * filters.pageSize,
    take: filters.pageSize,
  })

  const ids = items.map((item) => item.id)
  const [leadCounts, lastVisits] = await Promise.all([
    propertyRepository.leadCountsByProperty(ids),
    propertyRepository.lastVisitByProperty(ids),
  ])

  return {
    items: items.map((item) => ({
      ...item,
      leadCount: leadCounts.get(item.id) ?? 0,
      lastVisitAt: lastVisits.get(item.id) ?? null,
    })),
    total,
  }
}

// KPIs do topo do módulo — mesmo escopo por permissão da listagem, mas
// sobre o portfólio inteiro que casa com os filtros ativos (não só a
// página atual).
export async function getPropertyPortfolioStats(rawFilters: unknown) {
  const session = await requireSession()
  const filters = propertyFiltersSchema.parse(rawFilters ?? {})
  const where = await buildAdminScopedWhere(session, filters)
  // Os cards mostram a distribuição POR status — filtrar o dado de
  // entrada também por status zeraria todos os outros cards sempre que
  // um card fosse clicado (ex: em "Arquivados", nenhum imóvel também é
  // "Publicado", então esse card apareceria como 0). Os demais filtros
  // (cidade, busca...) continuam valendo, só o status é ignorado aqui.
  const { status: _status, ...statsWhere } = where

  const [stats, ids] = await Promise.all([
    propertyRepository.getPortfolioStats(statsWhere),
    propertyRepository.listPropertyIds(statsWhere),
  ])
  const leadCounts = await propertyRepository.leadCountsByProperty(ids)
  const totalLeads = [...leadCounts.values()].reduce((sum, count) => sum + count, 0)

  return { ...stats, totalLeads }
}

// Sugestões instantâneas da busca — só os campos que o dropdown mostra,
// mesmo escopo de permissão da listagem.
export async function suggestProperties(query: string) {
  const session = await requireSession()
  if (query.trim().length < 2) return []

  const canViewAll = await can(session.user, "property.view.all")
  const where: Prisma.PropertyWhereInput = {
    isLaunch: canViewAll ? undefined : false,
    OR: [
      { title: { contains: query, mode: "insensitive" } },
      { code: { contains: query, mode: "insensitive" } },
    ],
  }

  return propertyRepository.suggestProperties(where, 6)
}

async function assertBulkPermission(
  session: Awaited<ReturnType<typeof requireSession>>,
  permission: Parameters<typeof can>[1]
) {
  if (!(await can(session.user, permission))) {
    throw new UserError("Sem permissão para executar esta ação.")
  }
}

export type BulkResult = { done: number; failures: string[] }

// Ações em massa passam pelas mesmas regras da versão unitária, imóvel por
// imóvel. Os que não podem mudar voltam na lista com o motivo; os outros
// seguem.
async function runBulk(
  session: Session,
  ids: string[],
  action: (id: string) => Promise<unknown>
): Promise<BulkResult> {
  const codes = await propertyRepository.findCodesByIds(ids)
  const result: BulkResult = { done: 0, failures: [] }
  for (const id of ids) {
    try {
      await assertCanEditProperty(session, id)
      await action(id)
      result.done += 1
    } catch (error) {
      if (!(error instanceof UserError)) throw error
      result.failures.push(`${codes.get(id) ?? "Imóvel"}: ${error.message}`)
    }
  }
  return result
}

export async function bulkChangePropertyStatus(ids: string[], status: PropertyStatus): Promise<BulkResult> {
  const session = await requireSession()
  await assertBulkPermission(session, statusPermission(status))

  const result = await runBulk(session, ids, (id) => propertyService.changePropertyStatus(id, status))
  await logActivity({
    userId: session.user.id,
    action: `property.bulk_status.${status.toLowerCase()}`,
    entityType: "Property",
    entityId: ids.join(","),
    metadata: { count: result.done },
  })

  revalidatePropertyPaths()
  return result
}

export async function bulkArchiveProperties(ids: string[]): Promise<BulkResult> {
  const session = await requireSession()
  await assertBulkPermission(session, "property.delete")

  const result = await runBulk(session, ids, (id) => propertyService.archiveProperty(id))
  await logActivity({
    userId: session.user.id,
    action: "property.bulk_archive",
    entityType: "Property",
    entityId: ids.join(","),
    metadata: { count: result.done },
  })

  revalidatePropertyPaths()
  return result
}

export async function bulkReassignPropertyRealtor(ids: string[], realtorId: string | null) {
  const session = await requireSession()
  await assertBulkPermission(session, "property.edit")
  if (!(await can(session.user, "property.view.all"))) {
    throw new UserError("Só um administrador ou gerente troca o corretor responsável.")
  }

  await propertyRepository.bulkReassignRealtor(ids, realtorId)
  await logActivity({
    userId: session.user.id,
    action: "property.bulk_reassign_realtor",
    entityType: "Property",
    entityId: ids.join(","),
    metadata: { count: ids.length, realtorId },
  })

  revalidatePropertyPaths()
}

// Exporta o resultado filtrado atual (ou só os ids selecionados) como CSV
// — sem biblioteca externa, é só serializar o que já foi buscado.
export async function exportPropertiesCsv(input: { rawFilters?: unknown; ids?: string[] }) {
  const session = await requireSession()

  let where: Prisma.PropertyWhereInput
  if (input.ids && input.ids.length > 0) {
    const canViewAll = await can(session.user, "property.view.all")
    where = {
      id: { in: input.ids },
      isLaunch: canViewAll ? undefined : false,
    }
  } else {
    const filters = propertyFiltersSchema.parse(input.rawFilters ?? {})
    where = await buildAdminScopedWhere(session, filters)
  }

  const { items } = await propertyRepository.listProperties({ where, skip: 0, take: 5000 })

  const header = ["Código", "Título", "Finalidade", "Status", "Preço", "Cidade", "Bairro", "Corretor", "Visualizações"]
  const rows = items.map((item) => [
    item.code,
    item.title,
    item.purpose,
    item.status,
    item.price.toString(),
    item.city.name,
    item.neighborhood.name,
    item.realtor?.user.name ?? "",
    item.viewCount,
  ])

  return [header, ...rows].map((row) => row.map(toCsvValue).join(",")).join("\n")
}

// Uso público — sem autenticação, apenas imóveis publicados e não
// excluídos, de um tipo ainda ativo (ver PropertyType.active).
export async function listPublicProperties(rawFilters: unknown) {
  const filters = propertyFiltersSchema.parse(rawFilters ?? {})

  const where: Prisma.PropertyWhereInput = {
    ...buildCommonWhere(filters),
    status: "PUBLISHED",
    type: { active: true },
  }

  return propertyRepository.listProperties({
    where,
    skip: (filters.page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    // Destaque sempre na frente, independente do filtro/ordenação
    // padrão — é o objetivo do próprio campo "featured".
    orderBy: [{ featured: "desc" }, { createdAt: "desc" }],
  })
}

// Uso público — sem autenticação. Chamada sob demanda pelo menu mobile
// (só quando ele abre pela primeira vez), não a cada carregamento de
// página — não vale a pena tornar nenhuma página estática em dinâmica
// só por causa desse número.
export async function countPublicProperties() {
  return propertyRepository.countPublishedProperties()
}

// Uso público — sem autenticação. Só pro sitemap.xml.
export async function listPublicPropertySlugs() {
  return propertyRepository.listPublicPropertySlugs()
}

// Uso público — sem autenticação. Favoritos são guardados no localStorage
// do visitante (sem conta), então a página de favoritos manda os ids que
// tem aí e a gente busca os imóveis correspondentes (só publicados).
//
// Chamada direto do navegador por qualquer visitante: devolve só os campos
// do cartão (ver PropertyCardData). Nunca o registro completo, que leva
// endereço oculto e dados internos do corretor. Entrada validada porque
// vem de fora.
export async function listPropertiesByIds(ids: string[]) {
  const parsed = z.array(z.string().min(1).max(64)).max(200).safeParse(ids)
  if (!parsed.success || parsed.data.length === 0) return []

  return propertyRepository.listPublicPropertyCards(parsed.data)
}

export async function listFeaturedProperties(limit = 6) {
  return propertyRepository.listFeaturedProperties(limit)
}

export async function listRecentProperties(limit = 8) {
  return propertyRepository.listRecentProperties(limit)
}

export async function listPublicPropertiesByRealtor(realtorId: string, limit = 12) {
  return propertyRepository.listPublicPropertiesByRealtor(realtorId, limit)
}

export async function listLaunchProperties(limit = 6) {
  return propertyRepository.listLaunchProperties(limit)
}

export async function listSimilarProperties(
  input: { propertyId: string; cityId: string; typeId: string },
  limit = 4
) {
  return propertyRepository.listSimilarProperties(input, limit)
}

export async function getAdminProperty(id: string) {
  const session = await requireSession()
  const property = await propertyRepository.findPropertyById(id)
  if (!property) return null

  const canViewAll = await can(session.user, "property.view.all")
  if (!canViewAll && property.isLaunch) {
    throw new UserError("Sem permissão para visualizar este imóvel.")
  }

  return { ...property, canEdit: await canEditProperty(session, property), canReassign: canViewAll }
}

// Uso público — sem autenticação, apenas imóveis publicados.
export async function getPublicPropertyBySlug(slug: string) {
  return propertyRepository.findPropertyBySlugPublic(slug)
}

// Uso público — sem autenticação. Chamada de "fire and forget" pela
// página do imóvel; falha aqui não deve quebrar a renderização da página.
export async function trackPropertyView(id: string) {
  try {
    await propertyRepository.incrementPropertyViewCount(id)
  } catch {
    // ignora — contagem de visualização não é crítica
  }
}

// Usado no formulário de propostas para localizar um imóvel pelo código
// interno, sem precisar carregar a lista completa de imóveis num select.
export type PropertyPickerOption = {
  id: string
  code: string
  title: string
  imageUrl: string | null
  price: number
  realtorId: string | null
  location: string
}

// Busca de imóvel nos formulários (proposta, contrato): pelo código OU
// pelo nome. Código exato vem primeiro; se o nome bater com vários, a
// tela lista todos pra pessoa escolher. Mesma regra de lançamentos de
// findPropertyByCode.
export async function searchPropertiesForPicker(query: string): Promise<PropertyPickerOption[]> {
  const session = await requireSession()
  const q = query.trim()
  if (q.length < 2) return []
  const canViewAll = await can(session.user, "property.view.all")

  const rows = await prisma.property.findMany({
    where: {
      deletedAt: null,
      ...(canViewAll ? {} : { isLaunch: false }),
      OR: [
        { code: { contains: q, mode: "insensitive" } },
        { title: { contains: q, mode: "insensitive" } },
      ],
    },
    select: {
      id: true,
      code: true,
      title: true,
      price: true,
      realtorId: true,
      neighborhood: { select: { name: true } },
      city: { select: { name: true } },
      images: { orderBy: [{ isCover: "desc" }, { order: "asc" }], select: { url: true }, take: 1 },
    },
    orderBy: { createdAt: "desc" },
    take: 12,
  })

  const exact = q.toLowerCase()
  return rows
    .sort((a, b) => Number(b.code.toLowerCase() === exact) - Number(a.code.toLowerCase() === exact))
    .map((row) => ({
      id: row.id,
      code: row.code,
      title: row.title,
      imageUrl: row.images[0]?.url ?? null,
      price: Number(row.price),
      realtorId: row.realtorId,
      location: [row.neighborhood?.name, row.city?.name].filter(Boolean).join(", "),
    }))
}

export async function findPropertyByCode(code: string) {
  const session = await requireSession()
  // Sem o filtro de isLaunch, quem não tem property.view.all conseguia
  // achar um lançamento (preço, endereço, corretor) só sabendo o código —
  // a única busca administrativa do módulo que não aplicava essa regra.
  const canViewAll = await can(session.user, "property.view.all")
  const { items } = await propertyRepository.listProperties({
    where: {
      code: { equals: code, mode: "insensitive" },
      isLaunch: canViewAll ? undefined : false,
    },
    skip: 0,
    take: 1,
  })
  return items[0] ? serializeDecimals(items[0]) : null
}
