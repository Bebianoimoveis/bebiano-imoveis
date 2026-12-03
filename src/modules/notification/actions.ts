"use server"

import { auth } from "@/lib/auth"
import { can } from "@/lib/permissions"
import { formatCurrency, formatDateOnlyBR, formatTimeBR } from "@/lib/format"
import { brazilDateOnly, startOfDayBrazil, endOfDayBrazil } from "@/lib/date"
import * as notificationRepository from "@/modules/notification/repository"
import * as financialRepository from "@/modules/financial/repository"
import { listAdminAppointments } from "@/modules/appointment/actions"
import { APPOINTMENT_STATUS_LABELS } from "@/components/admin/agenda/appointment-status-badge"
import { UserError } from "@/lib/user-error"

async function requireSession() {
  const session = await auth()
  if (!session?.user) throw new UserError("Não autenticado.")
  return session
}

export type NotificationView = {
  id: string
  title: string
  message: string
  read: boolean
  createdAt: Date
  // "reminder" = calculado na hora (agenda/vencimento), some sozinho
  // quando a condição deixa de valer — não fica gravado no banco nem
  // pode ser marcado como lido individualmente.
  kind: "event" | "reminder"
  // Para onde o clique leva (lead, cliente, imóvel, compromisso...).
  href?: string
}

const DUE_SOON_DAYS = 3

// Dia do compromisso em Brasília, no formato que a agenda usa (?date=).
function agendaHref(appointment: { id: string; scheduledAt: Date | string }) {
  const day = new Date(appointment.scheduledAt).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })
  return `/admin/agenda?view=day&date=${day}&abrir=${appointment.id}`
}

// Lembretes de agenda/vencimento não são eventos — são um estado que vale
// "enquanto durar". Calcular na hora (em vez de gravar e ter que manter
// sincronizado com um cron) segue o mesmo padrão já usado pro "atrasado"
// dos lançamentos financeiros (ver financial/repository.ts).
async function buildLiveReminders(
  session: Awaited<ReturnType<typeof requireSession>>
): Promise<NotificationView[]> {
  const reminders: NotificationView[] = []

  const startOfDay = startOfDayBrazil()
  const endOfDay = endOfDayBrazil()

  try {
    const appointments = await listAdminAppointments({ from: startOfDay, to: endOfDay })
    for (const appointment of appointments) {
      if (appointment.status === "CANCELED" || appointment.status === "DONE" || appointment.status === "NO_SHOW") {
        continue
      }
      const time = formatTimeBR(appointment.scheduledAt)
      const withWho = appointment.lead?.name ?? appointment.client?.name ?? "sem contato vinculado"
      reminders.push({
        id: `appointment:${appointment.id}`,
        title: "Compromisso hoje",
        message: `${time} · ${withWho}`,
        read: false,
        createdAt: new Date(appointment.scheduledAt),
        kind: "reminder",
        href: agendaHref(appointment),
      })
    }

    // Passou o dia do compromisso e ninguém marcou o que aconteceu
    // (realizado/não compareceu/cancelado) — fica lembrando até alguém
    // atualizar o status, mesma lógica do "vencimento atrasado" do
    // financeiro. Janela de 30 dias pra não acumular lembrete de coisa
    // muito antiga que provavelmente já foi tratada fora do sistema.
    const overdueFrom = new Date(startOfDay)
    overdueFrom.setDate(overdueFrom.getDate() - 30)
    const overdueTo = new Date(startOfDay.getTime() - 1)
    const pastAppointments = await listAdminAppointments({ from: overdueFrom, to: overdueTo })
    for (const appointment of pastAppointments) {
      if (appointment.status === "CANCELED" || appointment.status === "DONE" || appointment.status === "NO_SHOW") {
        continue
      }
      const dateLabel = new Date(appointment.scheduledAt).toLocaleDateString("pt-BR", {
        timeZone: "America/Sao_Paulo",
        day: "2-digit",
        month: "2-digit",
      })
      const withWho = appointment.lead?.name ?? appointment.client?.name ?? "sem contato vinculado"
      reminders.push({
        id: `appointment-overdue:${appointment.id}`,
        title: "Falta atualizar o status da visita",
        message: `${dateLabel} · ${withWho} · ainda marcado como ${APPOINTMENT_STATUS_LABELS[appointment.status]}`,
        read: false,
        createdAt: new Date(appointment.scheduledAt),
        kind: "reminder",
        href: agendaHref(appointment),
      })
    }
  } catch {
    // Sem permissão de agenda pro usuário atual — sem lembrete, sem
    // quebrar o resto do sino.
  }

  if (await can(session.user, "financial.view")) {
    const dueSoon = await financialRepository.listEntriesDueSoon(DUE_SOON_DAYS)
    for (const entry of dueSoon) {
      // dueDate é dia puro: vence hoje ainda não está atrasado.
      const isOverdue = new Date(entry.dueDate) < brazilDateOnly()
      reminders.push({
        id: `financial:${entry.id}`,
        title: isOverdue ? "Vencimento atrasado" : "Vencimento próximo",
        message: `${entry.category} · ${formatCurrency(entry.amount.toString())} · vence em ${formatDateOnlyBR(entry.dueDate)}`,
        read: false,
        createdAt: new Date(entry.dueDate),
        kind: "reminder",
        href: `/admin/financeiro?tab=lancamentos&abrir=${entry.id}`,
      })
    }
  }

  return reminders
}

export async function listMyNotifications(): Promise<NotificationView[]> {
  const session = await requireSession()

  const [stored, reminders] = await Promise.all([
    notificationRepository.listNotifications(session.user.id, 20),
    buildLiveReminders(session),
  ])

  const links = await notificationRepository.resolveNotificationLinks(stored).catch(() => new Map<string, string>())

  const events: NotificationView[] = stored.map((notification) => ({
    id: notification.id,
    title: notification.title,
    message: notification.message,
    read: notification.read,
    createdAt: notification.createdAt,
    kind: "event",
    href: links.get(notification.id),
  }))

  return [...reminders, ...events].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
}

export async function markNotificationRead(id: string) {
  const session = await requireSession()
  if (id.startsWith("appointment:") || id.startsWith("financial:")) return
  await notificationRepository.markRead(id, session.user.id)
}

export async function markAllNotificationsRead() {
  const session = await requireSession()
  await notificationRepository.markAllRead(session.user.id)
}

// Só apaga aviso gravado. Lembrete (agenda/vencimento) não é apagável:
// ele some sozinho quando o compromisso ou o lançamento é resolvido.
export async function deleteNotification(id: string) {
  const session = await requireSession()
  if (id.includes(":")) return
  await notificationRepository.deleteNotification(id, session.user.id)
}

export async function deleteAllNotifications() {
  const session = await requireSession()
  await notificationRepository.deleteAllNotifications(session.user.id)
}

// Usado pelo sino pra saber, sem montar a lista toda, se chegou aviso
// novo (aí ele toca o som e recarrega a lista).
export async function getNotificationPulse(): Promise<{ latestAt: number }> {
  const session = await requireSession()
  const latest = await notificationRepository.findLatestNotification(session.user.id)
  return { latestAt: latest?.createdAt.getTime() ?? 0 }
}
