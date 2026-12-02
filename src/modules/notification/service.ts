import * as notificationRepository from "@/modules/notification/repository"

function leadNotificationText(lead: { name: string; origin: string; returning?: boolean; kind?: "contact" | "visit" }) {
  if (lead.kind === "visit") {
    return {
      title: lead.returning ? "Lead pediu visita" : "Novo lead",
      message: lead.returning
        ? `${lead.name} já era lead e pediu uma visita pelo site.`
        : `${lead.name} pediu uma visita pelo site e precisa de contato.`,
    }
  }
  if (lead.returning) {
    return {
      title: "Lead voltou a falar",
      message: `${lead.name} já era lead e mandou uma nova mensagem pelo site.`,
    }
  }
  return { title: "Novo lead", message: `${lead.name} chegou (${lead.origin}) e precisa de contato.` }
}

// Melhor esforço: uma falha ao gravar notificação nunca pode derrubar o
// fluxo principal (criar lead, criar imóvel) que disparou o aviso.
export async function notifyNewLead(
  lead: {
    id: string
    name: string
    realtorId: string | null
    origin: string
    // true quando a pessoa já era lead e mandou contato de novo.
    returning?: boolean
    kind?: "contact" | "visit"
  },
  excludeUserId?: string
) {
  try {
    const recipientIds = new Set<string>()

    if (lead.realtorId) {
      const userId = await notificationRepository.findUserIdByRealtorId(lead.realtorId)
      if (userId) recipientIds.add(userId)
    }

    const adminIds = await notificationRepository.findUserIdsWithPermission("lead.view.all")
    adminIds.forEach((id) => recipientIds.add(id))

    if (excludeUserId) recipientIds.delete(excludeUserId)

    await Promise.all(
      [...recipientIds].map((userId) =>
        notificationRepository.createNotification({
          userId,
          ...leadNotificationText(lead),
        })
      )
    )
  } catch (error) {
    console.error("notifyNewLead falhou", error)
  }
}

export async function notifyNewProperty(
  property: { id: string; title: string; code: string },
  creatorId: string
) {
  try {
    const recipientIds = (
      await notificationRepository.findUserIdsWithPermission("property.view.all")
    ).filter((id) => id !== creatorId)

    await Promise.all(
      recipientIds.map((userId) =>
        notificationRepository.createNotification({
          userId,
          title: "Novo imóvel captado",
          message: `${property.code} · ${property.title} foi cadastrado e está aguardando revisão.`,
        })
      )
    )
  } catch (error) {
    console.error("notifyNewProperty falhou", error)
  }
}

// Cliente preencheu os próprios dados pelo link enviado no WhatsApp.
export async function notifyClientSelfUpdate(client: { name: string; realtorId: string | null }) {
  try {
    const recipientIds = new Set<string>()
    if (client.realtorId) {
      const userId = await notificationRepository.findUserIdByRealtorId(client.realtorId)
      if (userId) recipientIds.add(userId)
    }
    const adminIds = await notificationRepository.findUserIdsWithPermission("client.view.all")
    adminIds.forEach((id) => recipientIds.add(id))

    await Promise.all(
      [...recipientIds].map((userId) =>
        notificationRepository.createNotification({
          userId,
          title: "Cadastro preenchido",
          message: `${client.name} preencheu os próprios dados pelo link.`,
        })
      )
    )
  } catch (error) {
    console.error("notifyClientSelfUpdate falhou", error)
  }
}
