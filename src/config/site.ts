// Domínio oficial do site. Todo link gerado pelo sistema (proposta,
// cadastro do cliente, links dos corretores, sitemap...) usa este endereço.
export const PRODUCTION_SITE_URL = "https://bebianoimoveis.com.br"

// A variável NEXT_PUBLIC_SITE_URL da Vercel ainda pode estar com o endereço
// *.vercel.app de antes do domínio próprio: nesse caso vale o domínio
// oficial. Sem a variável, produção usa o oficial e o resto usa localhost.
function resolveSiteUrl() {
  const fromEnv = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "")
  if (!fromEnv) return process.env.NODE_ENV === "production" ? PRODUCTION_SITE_URL : "http://localhost:3000"
  try {
    if (new URL(fromEnv).hostname.endsWith(".vercel.app")) return PRODUCTION_SITE_URL
  } catch {
    return PRODUCTION_SITE_URL
  }
  return fromEnv
}

export const siteConfig = {
  name: "Bebiano Imóveis",
  city: "Mogi das Cruzes",
  state: "SP",
  url: resolveSiteUrl(),
  whatsapp: process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? "",
  email: "bebianoimoveis@gmail.com",
  instagram: "https://www.instagram.com/bebianoimoveis",
}
