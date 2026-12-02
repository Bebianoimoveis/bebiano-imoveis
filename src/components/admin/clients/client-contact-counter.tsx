"use client"

import { useTransition } from "react"
import { toast } from "sonner"
import { Minus, Plus } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { logClientContact, removeLastClientContact, type ClientContactType } from "@/modules/client/actions"
import { actionErrorMessage } from "@/lib/action-error"

const MANUAL_OPTIONS: { type: ClientContactType; label: string }[] = [
  { type: "WHATSAPP", label: "WhatsApp" },
  { type: "CALL", label: "Ligação" },
  { type: "EMAIL", label: "E-mail" },
  { type: "VISIT", label: "Visita" },
]

// Quantas vezes a equipe falou com o cliente. Sobe sozinho quando alguém
// clica em WhatsApp, Ligar ou E-mail no painel; o "+" e o "−" corrigem à
// mão (contato feito fora do sistema, ou clique sem querer).
export function ClientContactCounter({
  clientId,
  count,
  onChange,
}: {
  clientId: string
  count: number
  onChange: () => void
}) {
  const [isPending, startTransition] = useTransition()

  function add(type: ClientContactType) {
    startTransition(async () => {
      try {
        await logClientContact(clientId, type, "manual")
        onChange()
      } catch (error) {
        toast.error(actionErrorMessage(error, "Não foi possível registrar o contato."))
      }
    })
  }

  function removeLast() {
    startTransition(async () => {
      try {
        await removeLastClientContact(clientId)
        onChange()
      } catch (error) {
        toast.error(actionErrorMessage(error, "Não foi possível remover o contato."))
      }
    })
  }

  return (
    <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-secondary/40 px-3 py-2">
      <div className="min-w-0">
        <p className="text-sm">
          <span className="font-semibold">{count}</span> {count === 1 ? "contato feito" : "contatos feitos"}
        </p>
        <p className="text-xs text-muted-foreground">
          Sobe sozinho ao clicar em WhatsApp, Ligar ou E-mail. Use − e + para corrigir.
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button
          type="button"
          size="icon"
          variant="outline"
          className="size-8"
          aria-label="Remover o último contato"
          title="Remover o último contato"
          onClick={removeLast}
          disabled={isPending || count === 0}
        >
          <Minus className="size-3.5" />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              size="icon"
              variant="outline"
              className="size-8"
              aria-label="Registrar contato"
              title="Registrar contato"
              disabled={isPending}
            >
              <Plus className="size-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {MANUAL_OPTIONS.map((option) => (
              <DropdownMenuItem key={option.type} onSelect={() => add(option.type)}>
                {option.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  )
}
