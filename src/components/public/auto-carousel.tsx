"use client"

import { useEffect, useRef, useState } from "react"

import { cn } from "@/lib/utils"

const ADVANCE_MS = 4000
// Depois que a pessoa mexe, espera mais antes de voltar a passar sozinho.
const PAUSE_AFTER_TOUCH_MS = 8000

// Carrossel do celular: envolve uma fileira com MOBILE_CAROUSEL e faz os
// cards passarem sozinhos, com bolinhas embaixo. Só age quando a fileira
// realmente rola pro lado (no computador ela vira grade e nada acontece).
export function AutoCarousel({ children }: { children: React.ReactNode }) {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const pausedUntil = useRef(0)
  const [count, setCount] = useState(0)
  const [active, setActive] = useState(0)

  function getScroller() {
    return wrapperRef.current?.firstElementChild as HTMLElement | null
  }

  // Ignora enfeites escondidos no celular (ex: a linha de "Como trabalhamos").
  function getCards(scroller: HTMLElement) {
    return (Array.from(scroller.children) as HTMLElement[]).filter((child) => child.offsetWidth > 1)
  }

  function cardOffset(scroller: HTMLElement, card: HTMLElement) {
    const scrollerBox = scroller.getBoundingClientRect()
    const cardBox = card.getBoundingClientRect()
    return cardBox.left + cardBox.width / 2 - (scrollerBox.left + scrollerBox.width / 2)
  }

  function currentIndex(scroller: HTMLElement, cards: HTMLElement[]) {
    // No fim da fileira o último card pode não chegar a ficar no centro.
    if (scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 2) return cards.length - 1
    let best = 0
    cards.forEach((card, index) => {
      if (Math.abs(cardOffset(scroller, card)) < Math.abs(cardOffset(scroller, cards[best]))) best = index
    })
    return best
  }

  function goTo(index: number) {
    const scroller = getScroller()
    if (!scroller) return
    const card = getCards(scroller)[index]
    if (!card) return
    scroller.scrollTo({ left: scroller.scrollLeft + cardOffset(scroller, card), behavior: "smooth" })
  }

  useEffect(() => {
    const wrapper = wrapperRef.current
    const scroller = getScroller()
    if (!wrapper || !scroller) return

    const measure = () => {
      const scrolls = scroller.scrollWidth > scroller.clientWidth + 4
      setCount(scrolls ? getCards(scroller).length : 0)
    }
    const resizeObserver = new ResizeObserver(measure)
    resizeObserver.observe(scroller)

    const onScroll = () => setActive(currentIndex(scroller, getCards(scroller)))
    const pause = () => {
      pausedUntil.current = Date.now() + PAUSE_AFTER_TOUCH_MS
    }
    scroller.addEventListener("scroll", onScroll, { passive: true })
    scroller.addEventListener("touchstart", pause, { passive: true })
    scroller.addEventListener("touchmove", pause, { passive: true })
    scroller.addEventListener("pointerdown", pause, { passive: true })

    // Só passa sozinho com a fileira na tela.
    let visible = false
    const visibilityObserver = new IntersectionObserver(([entry]) => (visible = entry.isIntersecting), {
      threshold: 0.6,
    })
    visibilityObserver.observe(scroller)

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)")
    const timer = setInterval(() => {
      if (!visible || document.hidden || reducedMotion.matches || Date.now() < pausedUntil.current) return
      if (scroller.scrollWidth <= scroller.clientWidth + 4) return
      const cards = getCards(scroller)
      const next = (currentIndex(scroller, cards) + 1) % cards.length
      if (next === 0) scroller.scrollTo({ left: 0, behavior: "smooth" })
      else goTo(next)
    }, ADVANCE_MS)

    return () => {
      clearInterval(timer)
      resizeObserver.disconnect()
      visibilityObserver.disconnect()
      scroller.removeEventListener("scroll", onScroll)
      scroller.removeEventListener("touchstart", pause)
      scroller.removeEventListener("touchmove", pause)
      scroller.removeEventListener("pointerdown", pause)
    }
    // As funções acima só leem o DOM pelo ref; o efeito roda uma vez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div>
      <div ref={wrapperRef}>{children}</div>
      {count > 1 ? (
        <div className="mt-1 flex justify-center sm:hidden">
          {Array.from({ length: count }, (_, index) => (
            <button
              key={index}
              type="button"
              aria-label={`Ver card ${index + 1} de ${count}`}
              aria-current={index === active}
              onClick={() => {
                pausedUntil.current = Date.now() + PAUSE_AFTER_TOUCH_MS
                goTo(index)
              }}
              className="flex h-6 items-center px-1"
            >
              <span
                className={cn(
                  "h-2 rounded-full transition-all duration-300",
                  index === active ? "w-5 bg-gold" : "w-2 bg-white/35"
                )}
              />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
