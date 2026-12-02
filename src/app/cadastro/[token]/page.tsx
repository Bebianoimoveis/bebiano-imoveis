import type { Metadata } from "next"

import { siteConfig } from "@/config/site"
import { prisma } from "@/lib/prisma"
import { readClientSelfFormToken } from "@/modules/client/self-form-actions"
import { ClientSelfForm } from "@/components/public/client-self-form"

export const metadata: Metadata = {
  title: `Seus dados — ${siteConfig.name}`,
  description: "Preencha seus dados para agilizar o atendimento.",
  robots: { index: false, follow: false },
}

export default async function ClientSelfFormPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  const client = await readClientSelfFormToken(token)

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border/60 bg-card">
        <div className="mx-auto flex max-w-2xl items-center px-5 py-4">
          <p className="font-heading text-lg font-semibold text-gold">{siteConfig.name}</p>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-5 py-8">
        {client ? (
          <>
            <div className="mb-6 space-y-1">
              <h1 className="font-heading text-2xl font-semibold tracking-tight">
                Olá, {client.name.split(" ")[0]}!
              </h1>
              <p className="text-sm text-muted-foreground">
                Preencha seus dados para agilizar seu atendimento. Só o seu corretor e a equipe da{" "}
                {siteConfig.name} têm acesso a eles.
              </p>
            </div>
            <ClientSelfForm
              token={token}
              defaultName={client.name}
              cities={await prisma.city.findMany({
                select: { id: true, name: true, state: true },
                orderBy: { name: "asc" },
              })}
            />
          </>
        ) : (
          <div className="space-y-2 rounded-[20px] border border-border/60 bg-card p-6">
            <h1 className="font-heading text-xl font-semibold">Link inválido ou vencido</h1>
            <p className="text-sm text-muted-foreground">
              Peça um novo link ao seu corretor pelo WhatsApp.
            </p>
          </div>
        )}
      </main>
    </div>
  )
}
