"use client"

import { useEffect, useRef, useState } from "react"
import { motion, useInView } from "motion/react"

import { AccentWord } from "@/components/public/accent-word"

// Números reais confirmados pela cliente. "Imóveis negociados" e "sonhos
// realizados" (placeholder do briefing original) foram removidos a
// pedido dela. Exportado pra Configurações usar como valor inicial do
// editor dessa seção (mesmo padrão do DEFAULT_STORY_TEXT).
export const DEFAULT_STATS = [
  { value: 1, suffix: "", label: "ano de mercado" },
  { value: 1000, suffix: "+", label: "clientes atendidos com transparência e segurança" },
  { value: 100, suffix: "%", label: "satisfação" },
]

export type AboutStat = { value: number; suffix: string; label: string }

function Counter({ value, suffix }: { value: number; suffix: string }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const inView = useInView(ref, { once: true, margin: "0px 0px -80px 0px" })
  const [display, setDisplay] = useState(0)

  useEffect(() => {
    if (!inView) return

    const duration = 1600
    const start = performance.now()

    let frame: number
    function tick(now: number) {
      const progress = Math.min((now - start) / duration, 1)
      // easeOutCubic — desacelera perto do final, sensação mais "premium"
      // que uma contagem linear.
      const eased = 1 - Math.pow(1 - progress, 3)
      setDisplay(Math.round(value * eased))
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [inView, value])

  return (
    <p ref={ref} className="font-heading text-2xl font-semibold tracking-tight text-gold sm:text-5xl">
      {display.toLocaleString("pt-BR")}
      {suffix}
    </p>
  )
}

export function AboutStats({ stats = DEFAULT_STATS }: { stats?: AboutStat[] }) {
  return (
    <section className="border-t border-b border-border/60 bg-secondary/30">
      <div className="mx-auto max-w-6xl px-4 py-7 sm:px-6 sm:py-20">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className="mb-6 text-center sm:mb-14"
        >
          <p className="text-xs font-medium tracking-widest text-gold-dark uppercase sm:text-sm">
            Números que contam nossa história
          </p>
          <h2 className="font-heading mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
            Resultados em <AccentWord>números</AccentWord>
          </h2>
        </motion.div>

        <div className="grid grid-cols-3 gap-3 sm:gap-8">
          {stats.map((stat) => (
            <div key={stat.label} className="flex flex-col items-center gap-1.5 text-center">
              <Counter value={stat.value} suffix={stat.suffix} />
              <p className="text-xs text-muted-foreground sm:text-sm">{stat.label}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
