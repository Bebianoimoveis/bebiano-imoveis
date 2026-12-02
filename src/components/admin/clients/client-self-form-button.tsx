"use client"

import { useTransition } from "react"
import { toast } from "sonner"
import { Link2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { WhatsAppIcon } from "@/components/shared/whatsapp-icon"
import { createClientSelfFormLink } from "@/modules/client/self-form-actions"
import { actionErrorMessage } from "@/lib/action-error"
import { whatsappNumber } from "@/lib/phone"
import { siteConfig } from "@/config/site"

// Manda pro cliente, pelo WhatsApp, um link onde ele mesmo preenche CPF,
// RG, endereço e o resto da Visão Geral. O que ele enviar cai direto no
// cadastro e o corretor recebe um aviso.
export function ClientSelfFormButton({ client }: { client: { id: string; name: string; phone: string } }) {
  const [isPending, startTransition] = useTransition()

  function message(url: string) {
    const firstName = client.name.trim().split(" ")[0]
    return `Olá, ${firstName}! Para agilizar seu atendimento na ${siteConfig.name}, preencha seus dados neste link: ${url}\n\nO link vale por 7 dias.`
  }

  function sendWhatsapp() {
    // A janela abre já no clique: aberta depois do await, o navegador
    // bloqueia como pop-up.
    const popup = window.open("about:blank", "_blank")
    startTransition(async () => {
      try {
        const { url } = await createClientSelfFormLink(client.id)
        const whatsappUrl = `https://wa.me/${whatsappNumber(client.phone)}?text=${encodeURIComponent(message(url))}`
        if (popup) popup.location.href = whatsappUrl
        else window.location.href = whatsappUrl
      } catch (error) {
        popup?.close()
        toast.error(actionErrorMessage(error, "Não foi possível gerar o link."))
      }
    })
  }

  function copyLink() {
    startTransition(async () => {
      try {
        const { url } = await createClientSelfFormLink(client.id)
        await navigator.clipboard.writeText(url)
        toast.success("Link copiado. Vale por 7 dias.")
      } catch (error) {
        toast.error(actionErrorMessage(error, "Não foi possível copiar o link."))
      }
    })
  }

  return (
    <div className="mb-5 rounded-xl border border-border/60 bg-secondary/40 p-3">
      <p className="text-sm font-medium">Deixe o cliente preencher</p>
      <p className="mb-3 text-xs text-muted-foreground">
        Envie um link pelo WhatsApp. O que ele preencher entra aqui no cadastro.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" className="gap-1.5" onClick={sendWhatsapp} disabled={isPending}>
          <WhatsAppIcon className="size-3.5" /> Pedir dados pelo WhatsApp
        </Button>
        <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={copyLink} disabled={isPending}>
          <Link2 className="size-3.5" /> Copiar link
        </Button>
      </div>
    </div>
  )
}
