"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { AlertTriangle, Search, X } from "lucide-react"

import { formatDateBR, formatTimeBR, formatDateTimeBR } from "@/lib/format"
import { Sheet } from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { APPOINTMENT_TYPE_OPTIONS } from "@/components/admin/agenda/appointment-type-badge"
import { WhatsAppIcon } from "@/components/shared/whatsapp-icon"
import {
  createAppointment,
  updateAppointment,
  checkAppointmentConflict,
} from "@/modules/appointment/actions"
import { suggestLeads } from "@/modules/lead/actions"
import { suggestClients } from "@/modules/client/actions"
import { findPropertyByCode } from "@/modules/property/actions"
import type { AppointmentListItem } from "@/modules/appointment/repository"
import type { AppointmentType } from "@/generated/prisma/client"
import { actionErrorMessage } from "@/lib/action-error"
import { whatsappNumber } from "@/lib/phone"

type RealtorOption = { id: string; user: { name: string } }
type LinkedItem = { id: string; label: string }

const DURATION_OPTIONS = [15, 30, 45, 60, 90, 120]

function toDatetimeLocal(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const WHATSAPP_TYPE_PHRASE: Record<AppointmentType, string> = {
  VISIT: "uma visita",
  CALL: "uma ligação",
  RETURN: "um retorno",
  OTHER: "um compromisso",
}

function buildWhatsAppMessage(name: string, type: AppointmentType, scheduledAt: Date) {
  const dateLabel = formatDateBR(scheduledAt, { day: "2-digit", month: "long" })
  const timeLabel = formatTimeBR(scheduledAt)
  return `Olá, ${name}! Agendamos ${WHATSAPP_TYPE_PHRASE[type]} para o dia ${dateLabel} às ${timeLabel}. Você pode confirmar sua presença?`
}

type PendingWhatsAppContact = { name: string; phone: string; type: AppointmentType; scheduledAt: Date }

// Combobox mínimo pra vincular lead/cliente por busca — mesmo espírito
// do padrão search-with-suggestions (LeadSearch/ClientSearch), só que
// selecionar um resultado define o vínculo em vez de navegar.
function LinkCombobox({
  label,
  placeholder,
  value,
  onChange,
  search,
}: {
  label: string
  placeholder: string
  value: LinkedItem | null
  onChange: (item: LinkedItem | null) => void
  search: (query: string) => Promise<{ id: string; label: string }[]>
}) {
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<{ id: string; label: string }[]>([])
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([])
      return
    }
    const timeout = setTimeout(() => search(query).then(setResults), 200)
    return () => clearTimeout(timeout)
  }, [query, search])

  if (value) {
    return (
      <div className="space-y-1.5">
        <Label>{label}</Label>
        <div className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2 text-sm">
          <span>{value.label}</span>
          <button type="button" onClick={() => onChange(null)} aria-label={`Remover ${label}`}>
            <X className="size-3.5 text-muted-foreground hover:text-foreground" />
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="relative space-y-1.5">
      <Label>{label}</Label>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder={placeholder}
          className="pl-8"
        />
      </div>
      {open && results.length > 0 ? (
        <div className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-border bg-popover shadow-xl">
          {results.map((result) => (
            <button
              key={result.id}
              type="button"
              onMouseDown={() => {
                onChange(result)
                setQuery("")
                setResults([])
              }}
              className="block w-full px-3 py-2 text-left text-sm hover:bg-secondary"
            >
              {result.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

export function AppointmentFormSheet({
  open,
  onOpenChange,
  realtors,
  appointment,
  defaultScheduledAt,
  leadId,
  clientId,
  propertyId,
  contextLabel,
  currentRealtorId,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  realtors: RealtorOption[]
  appointment?: AppointmentListItem | null
  defaultScheduledAt?: Date
  leadId?: string
  clientId?: string
  propertyId?: string
  contextLabel?: string
  /** Corretor do usuário logado, se ele próprio for um — pré-seleciona só
   *  a si mesmo. Sem isso o campo começa vazio; nunca cai num corretor
   *  qualquer (ex.: o primeiro da lista) sem o usuário escolher. */
  currentRealtorId?: string | null
}) {
  const router = useRouter()
  const isEditing = !!appointment
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [realtorId, setRealtorId] = useState("")
  const [type, setType] = useState<AppointmentType>("VISIT")
  const [typeLabel, setTypeLabel] = useState("")
  const [scheduledAt, setScheduledAt] = useState("")
  const [duration, setDuration] = useState(60)
  const [notes, setNotes] = useState("")
  const [lead, setLead] = useState<LinkedItem | null>(null)
  const [client, setClient] = useState<LinkedItem | null>(null)
  const [propertyCode, setPropertyCode] = useState("")
  const [property, setProperty] = useState<LinkedItem | null>(null)
  const [conflicts, setConflicts] = useState<{ id: string; label: string; time: string }[]>([])
  const [pendingWhatsApp, setPendingWhatsApp] = useState<PendingWhatsAppContact | null>(null)

  useEffect(() => {
    if (!open) return
    if (appointment) {
      setRealtorId(appointment.realtorId)
      setType(appointment.type)
      setTypeLabel(appointment.typeLabel ?? "")
      setScheduledAt(toDatetimeLocal(new Date(appointment.scheduledAt)))
      setDuration(appointment.durationMinutes)
      setNotes(appointment.notes ?? "")
      setLead(appointment.lead ? { id: appointment.lead.id, label: appointment.lead.name } : null)
      setClient(appointment.client ? { id: appointment.client.id, label: appointment.client.name } : null)
      setProperty(
        appointment.property
          ? { id: appointment.property.id, label: `${appointment.property.code} · ${appointment.property.title}` }
          : null
      )
    } else {
      setRealtorId(currentRealtorId ?? "")
      setType("VISIT")
      setTypeLabel("")
      setScheduledAt(toDatetimeLocal(defaultScheduledAt ?? new Date()))
      setDuration(60)
      setNotes("")
      setLead(null)
      setClient(null)
      setProperty(null)
      setPropertyCode("")
    }
    setConflicts([])
    setPendingWhatsApp(null)
    // Só reseta o formulário quando o Sheet abre (ou troca de compromisso
    // sendo editado) — nunca em qualquer outro re-render. `realtors` e
    // `currentRealtorId` viravam gatilho aqui porque são objetos/props
    // recriados a cada `router.refresh()` (inclusive o auto-refresh de
    // 30s do painel inteiro), o que limpava o campo de data/hora sozinho
    // enquanto a pessoa ainda estava digitando.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, appointment?.id])

  useEffect(() => {
    if (!realtorId || !scheduledAt) return
    const timeout = setTimeout(() => {
      checkAppointmentConflict({
        realtorId,
        scheduledAt,
        durationMinutes: duration,
        excludeId: appointment?.id,
      }).then((rows) =>
        setConflicts(
          rows.map((row) => ({
            id: row.id,
            label: row.lead?.name ?? row.client?.name ?? "Compromisso",
            time: formatDateTimeBR(row.scheduledAt),
          }))
        )
      )
    }, 300)
    return () => clearTimeout(timeout)
  }, [realtorId, scheduledAt, duration, appointment?.id])

  async function handleLookupProperty() {
    const found = await findPropertyByCode(propertyCode.trim())
    if (!found) {
      toast.error("Imóvel não encontrado com esse código.")
      return
    }
    setProperty({ id: found.id, label: `${found.code} · ${found.title}` })
    setPropertyCode("")
  }

  async function handleSubmit() {
    if (!realtorId || !scheduledAt) {
      toast.error("Informe corretor e data/hora.")
      return
    }

    setIsSubmitting(true)
    try {
      const payload = {
        realtorId,
        type,
        typeLabel: type === "OTHER" ? typeLabel : undefined,
        scheduledAt: new Date(scheduledAt),
        durationMinutes: duration,
        notes,
        leadId: lead?.id ?? leadId,
        clientId: client?.id ?? clientId,
        propertyId: property?.id ?? propertyId,
      }

      if (isEditing) {
        const result = await updateAppointment(appointment.id, payload)
        if (result.error) {
          toast.error(result.error, { duration: 8000 })
          return
        }
        toast.success("Compromisso atualizado.")
        onOpenChange(false)
        router.refresh()
      } else {
        const result = await createAppointment(payload)
        // Mesmo corretor com horário já ocupado: o servidor recusa.
        if (result.error || !result.appointment) {
          toast.error(result.error ?? "Erro ao salvar compromisso.", { duration: 8000 })
          return
        }
        const created = result.appointment
        toast.success("Compromisso agendado.")
        router.refresh()

        // Pergunta se quer avisar por WhatsApp em vez de já fechar — só
        // faz sentido se sobrar um telefone (lead ou cliente vinculado).
        const contact = created.lead ?? created.client
        if (contact?.phone) {
          setPendingWhatsApp({
            name: contact.name,
            phone: contact.phone,
            type: payload.type,
            scheduledAt: payload.scheduledAt,
          })
        } else {
          onOpenChange(false)
        }
      }
    } catch (error) {
      toast.error(actionErrorMessage(error, "Erro ao salvar compromisso."))
    } finally {
      setIsSubmitting(false)
    }
  }

  function handleSendWhatsApp() {
    if (!pendingWhatsApp) return
    const message = buildWhatsAppMessage(pendingWhatsApp.name, pendingWhatsApp.type, pendingWhatsApp.scheduledAt)
    window.open(`https://wa.me/${whatsappNumber(pendingWhatsApp.phone)}?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer")
    setPendingWhatsApp(null)
    onOpenChange(false)
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      side="right"
      title={isEditing ? "Editar compromisso" : "Novo compromisso"}
    >
      {pendingWhatsApp ? (
        <div className="flex flex-1 flex-col justify-between p-5">
          <div className="space-y-2">
            <p className="font-heading text-base font-semibold">Compromisso agendado!</p>
            <p className="text-sm text-muted-foreground">
              Quer avisar {pendingWhatsApp.name} pelo WhatsApp, confirmando a presença e informando
              o horário combinado?
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <Button className="gap-1.5" onClick={handleSendWhatsApp}>
              <WhatsAppIcon className="size-4" /> Enviar mensagem
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setPendingWhatsApp(null)
                onOpenChange(false)
              }}
            >
              Agora não
            </Button>
          </div>
        </div>
      ) : (
        <>
      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        {contextLabel ? <p className="text-sm text-muted-foreground">{contextLabel}</p> : null}

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label>Corretor</Label>
            <Select value={realtorId} onValueChange={setRealtorId}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Selecione" />
              </SelectTrigger>
              <SelectContent>
                {realtors.map((realtor) => (
                  <SelectItem key={realtor.id} value={realtor.id}>
                    {realtor.user.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Tipo</Label>
            <Select value={type} onValueChange={(v) => setType(v as AppointmentType)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {APPOINTMENT_TYPE_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {type === "OTHER" ? (
          <div className="space-y-1.5">
            <Label htmlFor="typeLabel">Qual é o tipo?</Label>
            <Input
              id="typeLabel"
              placeholder="Ex: entrega de chaves, vistoria..."
              value={typeLabel}
              onChange={(e) => setTypeLabel(e.target.value)}
            />
          </div>
        ) : null}

        <div className="grid grid-cols-[3fr_2fr] gap-3">
          <div className="space-y-1.5">
            <Label>Data e hora</Label>
            <Input
              type="datetime-local"
              className="min-w-0"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Duração</Label>
            <Select value={String(duration)} onValueChange={(v) => setDuration(Number(v))}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DURATION_OPTIONS.map((minutes) => (
                  <SelectItem key={minutes} value={String(minutes)}>
                    {minutes} min
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {conflicts.length > 0 ? (
          <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
            <div>
              <p className="font-medium">Horário ocupado — este corretor já tem compromisso nesse horário:</p>
              {conflicts.map((conflict) => (
                <p key={conflict.id}>
                  {conflict.label} · {conflict.time}
                </p>
              ))}
              <p className="mt-1 font-medium">Escolha outro horário ou outro corretor para salvar.</p>
            </div>
          </div>
        ) : null}

        {!leadId ? (
          <LinkCombobox
            label="Lead vinculado (opcional)"
            placeholder="Buscar lead por nome ou telefone"
            value={lead}
            onChange={setLead}
            search={async (query) => {
              const rows = await suggestLeads(query)
              return rows.map((row) => ({
                id: row.id,
                label: `${row.name} · ${row.phone}${row.realtor ? ` · ${row.realtor.user.name}` : ""}`,
              }))
            }}
          />
        ) : null}

        {!clientId ? (
          <LinkCombobox
            label="Cliente vinculado (opcional)"
            placeholder="Buscar cliente por nome ou código"
            value={client}
            onChange={setClient}
            search={async (query) => {
              const rows = await suggestClients(query)
              return rows.map((row) => ({
                id: row.id,
                label: `${row.name} · ${row.code}${row.realtor ? ` · ${row.realtor.user.name}` : ""}`,
              }))
            }}
          />
        ) : null}

        {!propertyId ? (
          <div className="space-y-1.5">
            <Label>Imóvel vinculado (opcional)</Label>
            {property ? (
              <div className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2 text-sm">
                <span>{property.label}</span>
                <button type="button" onClick={() => setProperty(null)} aria-label="Remover imóvel">
                  <X className="size-3.5 text-muted-foreground hover:text-foreground" />
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <Input
                  value={propertyCode}
                  onChange={(e) => setPropertyCode(e.target.value)}
                  placeholder="Ex: BB-1024"
                />
                <Button type="button" variant="outline" onClick={handleLookupProperty}>
                  Buscar
                </Button>
              </div>
            )}
          </div>
        ) : null}

        <div className="space-y-1.5">
          <Label>Observações</Label>
          <Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      </div>

      <div className="border-t border-border/60 p-4">
        <Button
          className="w-full"
          onClick={handleSubmit}
          disabled={
            isSubmitting ||
            // Cancelado/realizado não ocupa agenda, então pode ser editado.
            (conflicts.length > 0 && (!isEditing || ["SCHEDULED", "CONFIRMED"].includes(appointment.status)))
          }
        >
          {isSubmitting ? "Salvando..." : isEditing ? "Salvar alterações" : "Agendar compromisso"}
        </Button>
      </div>
        </>
      )}
    </Sheet>
  )
}
