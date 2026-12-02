"use client"

import { useCallback, useState } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"

// Painel de detalhe que pode ser aberto por link (?abrir=<id>), usado
// pelas notificações do sino. Ao fechar, tira o parâmetro da URL pra um
// recarregar da página não abrir o painel de novo.
export function useOpenFromUrl(): [string | null, (id: string | null) => void] {
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const fromUrl = searchParams.get("abrir")
  const [openId, setOpenId] = useState<string | null>(fromUrl)

  // Clicar em outra notificação estando já na mesma página: o link muda
  // e o painel troca (ajuste durante o render, sem efeito).
  const [lastFromUrl, setLastFromUrl] = useState(fromUrl)
  if (fromUrl !== lastFromUrl) {
    setLastFromUrl(fromUrl)
    if (fromUrl) setOpenId(fromUrl)
  }

  const update = useCallback(
    (id: string | null) => {
      setOpenId(id)
      if (id === null && searchParams.has("abrir")) {
        const params = new URLSearchParams(searchParams.toString())
        params.delete("abrir")
        const query = params.toString()
        router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
      }
    },
    [pathname, router, searchParams]
  )

  return [openId, update]
}
