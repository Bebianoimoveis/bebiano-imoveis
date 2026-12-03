"use client"

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react"
import { useRouter } from "next/navigation"
import { Bell, CalendarClock, CircleDollarSign, UserPlus, Building2, X, Volume2, VolumeX } from "lucide-react"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { formatRelativeTime } from "@/lib/format"
import {
  listMyNotifications,
  markAllNotificationsRead,
  deleteNotification,
  deleteAllNotifications,
  markNotificationRead,
  getNotificationPulse,
  type NotificationView,
} from "@/modules/notification/actions"
import { installNotificationSoundUnlock, playNotificationSound } from "@/lib/notification-sound"

// Busca de novo toda vez que o menu abre + a cada 2min em segundo plano,
// pra contagem no sino não ficar visivelmente desatualizada sem precisar
// de WebSocket/polling agressivo pra um painel administrativo pequeno.
const POLL_INTERVAL_MS = 120_000

// Checagem leve de aviso novo: quando chega um, toca o som e recarrega.
const PULSE_INTERVAL_MS = 20_000

// Som ligado/desligado fica salvo no navegador de cada pessoa.
const SOUND_KEY = "bebiano:notification-sound"
const SOUND_EVENT = "bebiano:notification-sound-change"

function subscribeSound(callback: () => void) {
  window.addEventListener(SOUND_EVENT, callback)
  window.addEventListener("storage", callback)
  return () => {
    window.removeEventListener(SOUND_EVENT, callback)
    window.removeEventListener("storage", callback)
  }
}

function readSoundOn() {
  return window.localStorage.getItem(SOUND_KEY) !== "off"
}

function setSoundOn(on: boolean) {
  window.localStorage.setItem(SOUND_KEY, on ? "on" : "off")
  window.dispatchEvent(new Event(SOUND_EVENT))
}

function iconFor(notification: NotificationView) {
  if (notification.id.startsWith("appointment:")) return CalendarClock
  if (notification.id.startsWith("financial:")) return CircleDollarSign
  if (notification.title === "Novo imóvel captado") return Building2
  return UserPlus
}

export function NotificationBell() {
  const [notifications, setNotifications] = useState<NotificationView[]>([])
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const router = useRouter()

  // Só a resposta mais recente vale: uma busca que demorou (ex: a que
  // roda ao abrir o menu) não pode trazer de volta um aviso já excluído.
  const requestSeq = useRef(0)
  const refresh = useCallback(() => {
    const seq = ++requestSeq.current
    listMyNotifications()
      .then((items) => {
        if (seq === requestSeq.current) setNotifications(items)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    refresh()
    const interval = setInterval(refresh, POLL_INTERVAL_MS)
    return () => clearInterval(interval)
  }, [refresh])

  useEffect(() => {
    if (open) refresh()
  }, [open, refresh])

  const soundOn = useSyncExternalStore(subscribeSound, readSoundOn, () => true)
  const soundOnRef = useRef(soundOn)
  useEffect(() => {
    soundOnRef.current = soundOn
  }, [soundOn])

  // Compara o horário do aviso mais recente: só toca quando chega um mais
  // novo do que o último visto (excluir um aviso não faz tocar).
  const latestSeenAt = useRef<number | null>(null)
  useEffect(() => {
    installNotificationSoundUnlock()
    function check() {
      getNotificationPulse()
        .then(({ latestAt }) => {
          const previous = latestSeenAt.current
          if (previous === null || latestAt > previous) latestSeenAt.current = latestAt
          if (previous === null || latestAt <= previous) return
          refresh()
          if (soundOnRef.current) playNotificationSound()
        })
        .catch(() => {})
    }
    check()
    const interval = setInterval(check, PULSE_INTERVAL_MS)
    return () => clearInterval(interval)
  }, [refresh])

  function toggleSound() {
    const next = !soundOn
    setSoundOn(next)
    if (next) playNotificationSound()
  }

  const unreadCount = notifications.filter((n) => !n.read).length

  async function handleItemClick(notification: NotificationView) {
    if (notification.href) {
      setOpen(false)
      router.push(notification.href)
    }
    if (notification.kind !== "event" || notification.read) return
    setNotifications((prev) => prev.map((n) => (n.id === notification.id ? { ...n, read: true } : n)))
    await markNotificationRead(notification.id).catch(() => {})
  }

  async function handleDelete(notification: NotificationView) {
    requestSeq.current++
    setNotifications((prev) => prev.filter((n) => n.id !== notification.id))
    await deleteNotification(notification.id).catch(() => {})
    refresh()
  }

  async function handleDeleteAll() {
    requestSeq.current++
    setNotifications((prev) => prev.filter((n) => n.kind !== "event"))
    setLoading(true)
    await deleteAllNotifications().catch(() => {})
    setLoading(false)
    refresh()
  }

  async function handleMarkAllRead() {
    setNotifications((prev) => prev.map((n) => (n.kind === "event" ? { ...n, read: true } : n)))
    setLoading(true)
    await markAllNotificationsRead().catch(() => {})
    setLoading(false)
  }

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Notificações"
          className="relative flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
        >
          <Bell className="size-[18px]" />
          {unreadCount > 0 ? (
            <span className="absolute top-1 right-1 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-medium text-primary-foreground">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          ) : null}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[min(22rem,calc(100vw-1rem))]">
        <div className="flex items-center justify-between px-1">
          <DropdownMenuLabel className="px-0">Notificações</DropdownMenuLabel>
          <div className="flex items-center">
            <button
              type="button"
              onClick={toggleSound}
              aria-label={soundOn ? "Desligar o som das notificações" : "Ligar o som das notificações"}
              title={soundOn ? "Som ligado (clique para desligar)" : "Som desligado (clique para ligar)"}
              className="flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              {soundOn ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
            </button>
            {notifications.some((n) => n.kind === "event" && !n.read) ? (
              <button
                type="button"
                onClick={handleMarkAllRead}
                disabled={loading}
                className="px-2 py-1 text-xs whitespace-nowrap text-primary hover:underline disabled:opacity-50"
              >
                Marcar como lidas
              </button>
            ) : null}
            {notifications.some((n) => n.kind === "event") ? (
              <button
                type="button"
                onClick={handleDeleteAll}
                disabled={loading}
                className="px-2 py-1 text-xs whitespace-nowrap text-muted-foreground hover:text-destructive hover:underline disabled:opacity-50"
              >
                Limpar todas
              </button>
            ) : null}
          </div>
        </div>

        {notifications.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-3 py-8 text-center">
            <Bell className="size-6 text-muted-foreground/50" />
            <p className="text-xs text-muted-foreground">Nenhuma notificação por enquanto.</p>
          </div>
        ) : (
          <div className="max-h-96 space-y-0.5 overflow-y-auto py-1">
            {notifications.map((notification) => {
              const Icon = iconFor(notification)
              return (
                <div key={notification.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => handleItemClick(notification)}
                    className="flex w-full items-start gap-2.5 rounded-lg px-2 py-2 pr-8 text-left text-sm transition-colors hover:bg-secondary"
                  >
                    <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground">
                      <Icon className="size-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate font-medium text-foreground">{notification.title}</span>
                        {notification.kind === "event" && !notification.read ? (
                          <span className="size-1.5 shrink-0 rounded-full bg-primary" />
                        ) : null}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">{notification.message}</span>
                      {notification.kind === "event" ? (
                        <span className="text-[11px] text-muted-foreground/70">
                          {formatRelativeTime(notification.createdAt)}
                        </span>
                      ) : null}
                    </span>
                  </button>
                  {/* Lembrete de agenda/vencimento não tem X: some sozinho quando resolvido. */}
                  {notification.kind === "event" ? (
                    <button
                      type="button"
                      aria-label="Excluir notificação"
                      title="Excluir"
                      onClick={() => handleDelete(notification)}
                      className="absolute top-2 right-1.5 flex size-6 items-center justify-center rounded-md text-muted-foreground opacity-100 transition-opacity hover:bg-background hover:text-destructive sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                    >
                      <X className="size-3.5" />
                    </button>
                  ) : null}
                </div>
              )
            })}
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
