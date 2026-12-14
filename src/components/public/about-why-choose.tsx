import {
  BadgeCheck,
  ClipboardCheck,
  FileCheck2,
  HandCoins,
  MapPin,
  MessagesSquare,
} from "lucide-react"

import { Reveal } from "@/components/motion/reveal"
import { StaggerGroup, StaggerItem } from "@/components/motion/stagger-group"
import { AccentWord } from "@/components/public/accent-word"
import { AutoCarousel } from "@/components/public/auto-carousel"
import { MOBILE_CAROUSEL, MOBILE_CAROUSEL_ITEM } from "@/components/public/mobile-carousel"
import { cn } from "@/lib/utils"
import { SectionBackdrop } from "@/components/public/section-backdrop"

const REASON_ICONS = [MapPin, HandCoins, MessagesSquare, FileCheck2, ClipboardCheck, BadgeCheck]

// Só título/texto são editáveis em Configurações — ícone e ordem ficam
// fixos no código.
export const DEFAULT_WHY_CHOOSE = [
  { title: "Especialistas locais", text: "Conhecimento profundo de cada região onde atuamos." },
  { title: "Avaliação gratuita", text: "Descubra o valor real do seu imóvel, sem custo." },
  { title: "Atendimento rápido", text: "Respostas ágeis, do primeiro contato à visita." },
  { title: "Documentação segura", text: "Conferência cuidadosa em cada etapa da negociação." },
  { title: "Negociação transparente", text: "Condições claras, sem surpresas no contrato." },
  { title: "Suporte completo", text: "Acompanhamento até depois da entrega das chaves." },
]

export type AboutWhyChooseReason = { title: string; text: string }

export function AboutWhyChoose({ reasons = DEFAULT_WHY_CHOOSE }: { reasons?: AboutWhyChooseReason[] }) {
  const REASONS = reasons.map((reason, index) => ({
    ...reason,
    icon: REASON_ICONS[index] ?? REASON_ICONS[0],
  }))

  return (
    <SectionBackdrop imageUrl="/images/about/why-choose.jpg">
      <div className="mx-auto max-w-6xl px-4 py-7 sm:px-6 sm:py-20">
      <Reveal className="mb-6 text-center sm:mb-12">
        <p className="text-xs font-medium tracking-widest text-gold-dark uppercase sm:text-sm">
          Sua confiança, nossa responsabilidade
        </p>
        <h2 className="font-heading mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
          Por que escolher a <AccentWord>Bebiano</AccentWord>
        </h2>
      </Reveal>

      <AutoCarousel>
        <StaggerGroup className={cn(MOBILE_CAROUSEL, "sm:grid-cols-2 lg:grid-cols-3")}>
          {REASONS.map((reason) => (
            <StaggerItem
              key={reason.title}
              className={cn(MOBILE_CAROUSEL_ITEM, "flex items-start gap-3 rounded-[20px] border border-white/10 bg-card/80 p-4 backdrop-blur-sm sm:gap-4 sm:p-6 transition-all duration-500 hover:-translate-y-1 hover:ring-1 hover:ring-gold/30")}
            >
              <div className="flex size-9 shrink-0 sm:size-11 items-center justify-center rounded-full bg-primary/15">
                <reason.icon className="size-4 text-gold sm:size-5" strokeWidth={1.5} />
              </div>
              <div>
                <p className="font-medium text-foreground">{reason.title}</p>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{reason.text}</p>
              </div>
            </StaggerItem>
          ))}
        </StaggerGroup>
      </AutoCarousel>
    </div>
    </SectionBackdrop>
  )
}
