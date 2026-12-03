import { prisma } from "@/lib/prisma"
import type { PermissionKey } from "@/lib/permissions"

export function createNotification(input: {
  userId: string
  title: string
  message: string
}) {
  return prisma.notification.create({ data: input })
}

export function listNotifications(userId: string, limit = 20) {
  return prisma.notification.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: limit,
  })
}

export function countUnread(userId: string) {
  return prisma.notification.count({ where: { userId, read: false } })
}

export function markRead(id: string, userId: string) {
  return prisma.notification.updateMany({ where: { id, userId }, data: { read: true } })
}

export function markAllRead(userId: string) {
  return prisma.notification.updateMany({ where: { userId, read: false }, data: { read: true } })
}

export async function findUserIdByRealtorId(realtorId: string): Promise<string | null> {
  const realtor = await prisma.realtor.findUnique({
    where: { id: realtorId },
    select: { userId: true },
  })
  return realtor?.userId ?? null
}

// Usado pra avisar todo mundo com determinada permissão (ex: admins/
// gestores quando um lead ou imóvel novo aparece) sem precisar manter uma
// lista fixa de "quem é admin" em cada gatilho de notificação.
export async function findUserIdsWithPermission(permission: PermissionKey): Promise<string[]> {
  const users = await prisma.user.findMany({
    where: {
      active: true,
      deletedAt: null,
      role: { permissions: { some: { permission: { key: permission } } } },
    },
    select: { id: true },
  })
  return users.map((user) => user.id)
}

// O aviso gravado não guarda o id do que ele fala, só o texto. Pra o
// clique abrir o item certo, acha o lead/cliente/imóvel pelo nome ou
// código que está na mensagem (vale também pros avisos antigos).
type StoredNotification = { id: string; title: string; message: string; createdAt: Date }

const LEAD_TITLES = new Set(["Novo lead", "Lead voltou a falar", "Lead pediu visita"])

function leadNameFrom(message: string) {
  return message.match(/^(.+?) (?:chegou \(|já era lead|pediu uma visita)/)?.[1]
}

function clientNameFrom(message: string) {
  return message.match(/^(.+?) preencheu os próprios dados/)?.[1]
}

function propertyCodeFrom(message: string) {
  return message.match(/^(\S+) · /)?.[1]
}

export async function resolveNotificationLinks(items: StoredNotification[]): Promise<Map<string, string>> {
  const links = new Map<string, string>()

  const leadNames = [...new Set(items.filter((n) => LEAD_TITLES.has(n.title)).map((n) => leadNameFrom(n.message)).filter((v): v is string => !!v))]
  const clientNames = [...new Set(items.filter((n) => n.title === "Cadastro preenchido").map((n) => clientNameFrom(n.message)).filter((v): v is string => !!v))]
  const propertyCodes = [...new Set(items.filter((n) => n.title === "Novo imóvel captado").map((n) => propertyCodeFrom(n.message)).filter((v): v is string => !!v))]

  const [leads, clients, properties] = await Promise.all([
    leadNames.length
      ? prisma.lead.findMany({
          where: { name: { in: leadNames }, deletedAt: null },
          select: { id: true, name: true, createdAt: true, clientId: true },
          orderBy: { createdAt: "desc" },
        })
      : [],
    clientNames.length
      ? prisma.client.findMany({
          where: { name: { in: clientNames }, deletedAt: null },
          select: { id: true, name: true },
          orderBy: { updatedAt: "desc" },
        })
      : [],
    propertyCodes.length
      ? prisma.property.findMany({ where: { code: { in: propertyCodes } }, select: { id: true, code: true } })
      : [],
  ])

  for (const item of items) {
    if (LEAD_TITLES.has(item.title)) {
      const name = leadNameFrom(item.message)
      if (!name) continue
      const sameName = leads.filter((lead) => lead.name === name)
      // O lead mais recente criado até o momento do aviso (um minuto de
      // folga). Homônimo criado depois não conta.
      const lead =
        sameName.find((candidate) => candidate.createdAt.getTime() <= item.createdAt.getTime() + 60_000) ??
        sameName[0]
      if (!lead) links.set(item.id, `/admin/leads?search=${encodeURIComponent(name)}`)
      else if (lead.clientId) links.set(item.id, `/admin/clientes?abrir=${lead.clientId}`)
      else links.set(item.id, `/admin/leads?abrir=${lead.id}`)
    } else if (item.title === "Cadastro preenchido") {
      const name = clientNameFrom(item.message)
      const client = clients.find((candidate) => candidate.name === name)
      if (client) links.set(item.id, `/admin/clientes?abrir=${client.id}`)
      else if (name) links.set(item.id, `/admin/clientes?search=${encodeURIComponent(name)}`)
    } else if (item.title === "Novo imóvel captado") {
      const code = propertyCodeFrom(item.message)
      const property = properties.find((candidate) => candidate.code === code)
      if (property) links.set(item.id, `/admin/imoveis/${property.id}`)
    }
  }

  return links
}

export function deleteNotification(id: string, userId: string) {
  return prisma.notification.deleteMany({ where: { id, userId } })
}

export function deleteAllNotifications(userId: string) {
  return prisma.notification.deleteMany({ where: { userId } })
}

// Checagem leve do sino (a cada poucos segundos): só o aviso mais recente.
export function findLatestNotification(userId: string) {
  return prisma.notification.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: { id: true, createdAt: true },
  })
}
