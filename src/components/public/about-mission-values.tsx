import { Compass, Eye, Heart, Target } from "lucide-react"

import { Reveal } from "@/components/motion/reveal"
import { StaggerGroup, StaggerItem } from "@/components/motion/stagger-group"
import { AccentWord } from "@/components/public/accent-word"
import { SectionBackdrop } from "@/components/public/section-backdrop"
import { AutoCarousel } from "@/components/public/auto-carousel"
import { MOBILE_CAROUSEL, MOBILE_CAROUSEL_ITEM } from "@/components/public/mobile-carousel"
import { cn } from "@/lib/utils"

const BACKGROUND = "/images/about/mission.jpg"

// Só o texto de cada card é editável em Configurações — título e ícone
// ficam fixos (são a identidade da seção, não conteúdo institucional).
export const DEFAULT_MISSION_VALUES = {
  missao:
    "Transformar vidas por meio do mercado imobiliário, desenvolvendo corretores de imóveis de excelência, profissionais autônomos comprometidos em realizar sonhos, servindo com propósito cada pessoa que Deus colocar em seus caminhos.",
  visao:
    "Ser a imobiliária de referência da região do Alto Tietê, reconhecida pela excelência, credibilidade, profissionalismo e, acima de tudo, pela confiança que construímos em cada relacionamento com nossos parceiros e clientes.",
  valores:
    "Ser uma empresa que acredita, valoriza, reconhece e investe em pessoas, ajudando e somando no propósito individual de cada cliente e cada corretor, formando profissionais com fundamentos, valores e princípios bíblicos e cristãos.",
  proposito:
    "Acreditamos em pessoas, investimos em talentos e fortalecemos propósitos. Ajudamos cada cliente e cada corretor a avançar em seu propósito, formando profissionais firmados em valores, princípios e fundamentos cristãos, para transformar vidas e glorificar a Deus em tudo o que fazemos.",
}

export type AboutMissionValuesContent = typeof DEFAULT_MISSION_VALUES

export function AboutMissionValues({
  content = DEFAULT_MISSION_VALUES,
}: {
  content?: AboutMissionValuesContent
}) {
  const CARDS = [
    { icon: Target, title: "Missão", text: content.missao },
    { icon: Eye, title: "Visão", text: content.visao },
    { icon: Heart, title: "Valores", text: content.valores },
    { icon: Compass, title: "Propósito", text: content.proposito },
  ]

  return (
    <SectionBackdrop imageUrl={BACKGROUND}>
      <div className="mx-auto max-w-6xl px-4 py-7 sm:px-6 sm:py-20">
      <Reveal className="mb-6 text-center sm:mb-12">
        <p className="text-xs font-medium tracking-widest text-gold-dark uppercase sm:text-sm">
          O que nos move
        </p>
        <h2 className="font-heading mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
          Missão, Visão, Valores e <AccentWord>Propósito</AccentWord>
        </h2>
      </Reveal>

      <AutoCarousel>
        <StaggerGroup className={cn(MOBILE_CAROUSEL, "sm:grid-cols-2 lg:grid-cols-4")}>
          {CARDS.map((card) => (
            <StaggerItem
              key={card.title}
              className={cn(MOBILE_CAROUSEL_ITEM, "group flex flex-col items-center gap-2 rounded-[20px] border border-white/10 bg-card/75 p-5 text-center sm:gap-4 sm:p-8 backdrop-blur-sm transition-all duration-500 hover:-translate-y-1.5 hover:shadow-xl hover:shadow-black/30 hover:ring-1 hover:ring-gold/30")}
            >
              <div className="flex size-10 items-center sm:size-14 justify-center rounded-full bg-primary/15 transition-transform duration-500 group-hover:scale-110">
                <card.icon className="size-5 text-gold sm:size-6" strokeWidth={1.5} />
              </div>
              <h3 className="font-heading text-xl font-semibold tracking-tight sm:text-3xl">{card.title}</h3>
              <p className="text-sm leading-relaxed text-white/75">{card.text}</p>
            </StaggerItem>
          ))}
        </StaggerGroup>
      </AutoCarousel>
      </div>
    </SectionBackdrop>
  )
}
