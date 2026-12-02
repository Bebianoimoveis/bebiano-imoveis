import { createHmac, timingSafeEqual } from "node:crypto"

// Link assinado com o AUTH_SECRET: carrega o id e a validade, e só o
// servidor consegue gerar uma assinatura válida. Não precisa guardar nada
// no banco. "purpose" separa os usos, pra um link de um tipo nunca valer
// em outro.
function secret() {
  const value = process.env.AUTH_SECRET
  if (!value) throw new Error("AUTH_SECRET não configurado.")
  return value
}

function sign(purpose: string, payload: string) {
  return createHmac("sha256", secret()).update(`${purpose}:${payload}`).digest("base64url")
}

export function createSignedToken(purpose: string, id: string, ttlMs: number) {
  const payload = `${id}.${(Date.now() + ttlMs).toString(36)}`
  return `${payload}.${sign(purpose, payload)}`
}

// Devolve o id se a assinatura confere e o link não venceu; senão null.
export function readSignedToken(purpose: string, token: string): string | null {
  const parts = token.split(".")
  if (parts.length !== 3) return null
  const [id, expiresAt, signature] = parts
  const payload = `${id}.${expiresAt}`

  const expected = Buffer.from(sign(purpose, payload))
  const received = Buffer.from(signature)
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null

  const expiresAtMs = parseInt(expiresAt, 36)
  if (!Number.isFinite(expiresAtMs) || expiresAtMs < Date.now()) return null
  return id || null
}
