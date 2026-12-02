import { Building2, Crown, Home, Key, TrendingUp, UserCheck, UserPlus, Users } from "lucide-react"

import { StatCard } from "@/components/admin/dashboard/stat-card"

type Stats = {
  total: number
  active: number
  newInPeriod: number
  buyers: number
  sellers: number
  tenants: number
  investors: number
  vip: number
}

export type ClientKpiKey = "total" | "active" | "new" | "vip" | "buyers" | "sellers" | "tenants" | "investors"
export type ClientKpiLinks = Record<ClientKpiKey, { href: string; active: boolean }>

// Clicar num card filtra a lista logo abaixo (e clicar de novo tira o filtro).
export function ClientKpis({ stats, links }: { stats: Stats; links: ClientKpiLinks }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:gap-4 lg:grid-cols-4 xl:grid-cols-4">
      <StatCard
        icon={<Users className="size-5" />}
        label="Total de clientes"
        href={links.total.href}
        active={links.total.active}
        value={String(stats.total)}
        description="Cadastrados no CRM"
      />
      <StatCard
        icon={<UserCheck className="size-5" />}
        label="Clientes ativos"
        href={links.active.href}
        active={links.active.active}
        value={String(stats.active)}
        description="Status ativo"
      />
      <StatCard
        icon={<UserPlus className="size-5" />}
        label="Novos clientes"
        href={links.new.href}
        active={links.new.active}
        value={String(stats.newInPeriod)}
        description="Últimos 30 dias"
      />
      <StatCard
        icon={<Crown className="size-5" />}
        label="Clientes VIP"
        href={links.vip.href}
        active={links.vip.active}
        value={String(stats.vip)}
        description="Marcados como VIP"
      />
      <StatCard
        icon={<Home className="size-5" />}
        label="Compradores"
        href={links.buyers.href}
        active={links.buyers.active}
        value={String(stats.buyers)}
        description="Tipo: comprador"
      />
      <StatCard
        icon={<TrendingUp className="size-5" />}
        label="Vendedores"
        href={links.sellers.href}
        active={links.sellers.active}
        value={String(stats.sellers)}
        description="Tipo: vendedor"
      />
      <StatCard
        icon={<Key className="size-5" />}
        label="Locatários"
        href={links.tenants.href}
        active={links.tenants.active}
        value={String(stats.tenants)}
        description="Tipo: locatário"
      />
      <StatCard
        icon={<Building2 className="size-5" />}
        label="Investidores"
        href={links.investors.href}
        active={links.investors.active}
        value={String(stats.investors)}
        description="Tipo: investidor"
      />
    </div>
  )
}
