import { CalendarCheck, Handshake, KeyRound, Search, SearchCheck } from "lucide-react"

import { Reveal } from "@/components/motion/reveal"
import { StaggerGroup, StaggerItem } from "@/components/motion/stagger-group"
import { AccentWord } from "@/components/public/accent-word"
import { AutoCarousel } from "@/components/public/auto-carousel"
import { MOBILE_CAROUSEL, MOBILE_CAROUSEL_ITEM } from "@/components/public/mobile-carousel"
import { cn } from "@/lib/utils"
import { SectionBackdrop } from "@/components/public/section-backdrop"

const STEP_ICONS = [Search, SearchCheck, CalendarCheck, Handshake, KeyRound]

// Só título/texto são editáveis em Configurações — ícone e ordem ficam
// fixos no código.
export const DEFAULT_HOW_WE_WORK = [
  {
    title: "Entendemos sua necessidade",
    text: "Conversamos para entender o que você busca: perfil, região, orçamento e prazo.",
  },
  {
    title: "Selecionamos os melhores imóveis",
    text: "Filtramos o catálogo para trazer só opções que fazem sentido para você.",
  },
  {
    title: "Agendamos visitas",
    text: "Organizamos visitas no seu ritmo, com um corretor dedicado acompanhando cada uma.",
  },
  {
    title: "Negociamos",
    text: "Conduzimos a negociação com transparência, sempre defendendo seu melhor interesse.",
  },
  {
    title: "Concluímos sua conquista",
    text: "Cuidamos da documentação até a entrega das chaves — o fechamento de uma nova fase.",
  },
]

export type AboutHowWeWorkStep = { title: string; text: string }

export function AboutHowWeWork({ steps = DEFAULT_HOW_WE_WORK }: { steps?: AboutHowWeWorkStep[] }) {
  const STEPS = steps.map((step, index) => ({
    ...step,
    icon: STEP_ICONS[index] ?? STEP_ICONS[0],
  }))

  return (
    <SectionBackdrop imageUrl="/images/about/how-we-work.jpg"
      mobilePositionClassName="object-[68%_40%] sm:object-center">
      <div className="mx-auto max-w-6xl px-4 py-7 sm:px-6 sm:py-20">
      <Reveal className="mb-6 text-center sm:mb-14">
        <p className="text-xs font-medium tracking-widest text-gold-dark uppercase sm:text-sm">
          Do primeiro contato às chaves na mão
        </p>
        <h2 className="font-heading mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
          Como <AccentWord>trabalhamos</AccentWord>
        </h2>
      </Reveal>

      <AutoCarousel>
        <StaggerGroup className={cn(MOBILE_CAROUSEL, "relative sm:grid-cols-5 sm:gap-4")}>
          {/* Linha conectora — só no desktop, atrás dos círculos numerados */}
          <div className="pointer-events-none absolute top-7 right-0 left-0 hidden h-px bg-border sm:block" />

          {STEPS.map((step, index) => (
            <StaggerItem
              key={step.title}
              className={cn(
                MOBILE_CAROUSEL_ITEM,
                "relative flex flex-col items-center gap-2 rounded-[20px] border border-border/60 bg-card p-4 text-center sm:items-start sm:gap-3 sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0 sm:text-left"
              )}
            >
              <div className="relative z-10 flex size-10 shrink-0 sm:size-14 items-center justify-center rounded-full bg-card ring-1 ring-gold/40">
                <step.icon className="size-5 text-gold sm:size-6" strokeWidth={1.5} />
              </div>
              <p className="text-xs font-medium tracking-widest text-gold-dark uppercase">
                Passo {index + 1}
              </p>
              <p className="font-heading text-base font-semibold">{step.title}</p>
              <p className="text-sm leading-relaxed text-muted-foreground">{step.text}</p>
            </StaggerItem>
          ))}
        </StaggerGroup>
      </AutoCarousel>
    </div>
    </SectionBackdrop>
  )
}
