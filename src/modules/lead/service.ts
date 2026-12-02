import type { ContactRequestInput, VisitRequestInput } from "@/modules/lead/schema"
import * as leadRepository from "@/modules/lead/repository"
import type { LeadAttributionInput } from "@/modules/lead/repository"
import * as appointmentRepository from "@/modules/appointment/repository"
import * as attributionService from "@/modules/attribution/service"
import type { ResolvedRealtorForLead } from "@/modules/attribution/service"
import * as propertyRepository from "@/modules/property/repository"
import * as notificationService from "@/modules/notification/service"
import { UserError } from "@/lib/user-error"

class SpamRejectedError extends Error {}

// 2000ms rejeitava envios reais demais: a mensagem já vem pré-preenchida
// (defaultValue) e nome/telefone costumam vir de autofill do navegador,
// então uma pessoa de verdade consegue enviar em menos de 2s sem ter
// mexido em nada digitando. Bots ingênuos ainda são pegos por qualquer
// limite baixo (enviam quase instantaneamente); bots sofisticados já
// simulam um delay proposital, então um limite mais alto não pega esses
// de qualquer forma — só o honeypot continua sendo a defesa real contra
// eles.
const MIN_FILL_TIME_MS = 800

// Heurística simples e sem dependências externas: bots costumam preencher
// o campo honeypot (invisível para humanos) e enviar o formulário quase
// instantaneamente após ele aparecer na página.
function assertLooksHuman(input: { honeypot?: string; startedAt: number }) {
  if (input.honeypot) {
    throw new SpamRejectedError("Envio rejeitado.")
  }

  const elapsed = Date.now() - input.startedAt
  if (elapsed < MIN_FILL_TIME_MS) {
    throw new SpamRejectedError("Envio rejeitado.")
  }
}

// resolveRealtorForNewLead espera o id do corretor responsável pelo
// imóvel (fallback quando não há atribuição por cookie), não o id do
// imóvel em si — por isso o lookup aqui em vez de repassar
// input.propertyId direto.
async function resolveRealtorForLeadInput(propertyId?: string | null) {
  const propertyRealtorId = propertyId
    ? await propertyRepository.findPropertyRealtorId(propertyId)
    : null
  return attributionService.resolveRealtorForNewLead(propertyRealtorId)
}

// Achata o resultado da atribuição pro formato que os repositórios
// esperam gravar no Lead — só um lugar decide "qual corretor" (attribution
// service), aqui só reformata.
function toLeadAttribution(resolved: ResolvedRealtorForLead): LeadAttributionInput {
  return {
    realtorId: resolved.realtorId,
    visitorId: resolved.attribution?.visitorId,
    referralSource: resolved.attribution?.referralSource,
    landingUrl: resolved.attribution?.landingUrl,
    utmSource: resolved.attribution?.utmSource,
    utmMedium: resolved.attribution?.utmMedium,
    utmCampaign: resolved.attribution?.utmCampaign,
  }
}

export async function submitPublicContactRequest(
  input: ContactRequestInput,
  ipAddress?: string
) {
  assertLooksHuman(input)

  const resolved = await resolveRealtorForLeadInput(input.propertyId)

  const result = await leadRepository.createContactRequestWithLead({
    name: input.name,
    phone: input.phone,
    email: input.email,
    message: input.message,
    propertyId: input.propertyId,
    source: input.source,
    ipAddress,
    attribution: toLeadAttribution(resolved),
  })

  // Avisa sempre: lead novo ou alguém que já era lead voltando a falar.
  // Com await: sem ele a Vercel pode encerrar a função antes de gravar.
  await notificationService.notifyNewLead({
    id: result.lead.id,
    name: result.lead.name,
    realtorId: result.lead.realtorId,
    origin: "site",
    returning: !result.isNewLead,
    kind: "contact",
  })

  return result
}

export async function submitPublicVisitRequest(input: VisitRequestInput) {
  assertLooksHuman(input)

  // preferredDate: "2026-08-20", preferredTime: "14:00" — offset de
  // Brasília (-03:00) explícito. Sem isso, em produção (runtime da Vercel
  // em UTC) "14:00" seria interpretado como 14h UTC = 11h em Brasília,
  // um erro de 3h no horário agendado.
  const scheduledAt = new Date(
    `${input.preferredDate}T${input.preferredTime}:00-03:00`
  )
  if (Number.isNaN(scheduledAt.getTime())) {
    throw new UserError("Data ou horário inválido.")
  }
  if (scheduledAt.getTime() < Date.now()) {
    throw new UserError("Esse horário já passou. Escolha outro.")
  }

  const resolved = await resolveRealtorForLeadInput(input.propertyId)

  const result = await appointmentRepository.createVisitRequestWithLead({
    name: input.name,
    phone: input.phone,
    propertyId: input.propertyId,
    scheduledAt,
    message: input.message ?? undefined,
    attribution: toLeadAttribution(resolved),
  })

  // Avisa sempre: lead novo ou alguém que já era lead voltando a falar.
  // Com await: sem ele a Vercel pode encerrar a função antes de gravar.
  await notificationService.notifyNewLead({
    id: result.lead.id,
    name: result.lead.name,
    realtorId: result.lead.realtorId,
    origin: "site",
    returning: !result.isNewLead,
    kind: "visit",
  })

  return result
}

export { SpamRejectedError }
