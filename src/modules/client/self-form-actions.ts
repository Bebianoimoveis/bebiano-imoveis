"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { auth } from "@/lib/auth"
import { can } from "@/lib/permissions"
import { isRateLimited } from "@/lib/rate-limit"
import { getClientIp } from "@/lib/client-ip"
import { createSignedToken, readSignedToken } from "@/lib/signed-token"
import { UserError } from "@/lib/user-error"
import { siteConfig } from "@/config/site"
import type { Prisma } from "@/generated/prisma/client"
import * as clientRepository from "@/modules/client/repository"
import * as notificationService from "@/modules/notification/service"
import { CLIENT_MARITAL_STATUS_OPTIONS } from "@/modules/client/marital-status"

// Link que o corretor manda pelo WhatsApp pro cliente preencher os
// próprios dados (CPF, RG, endereço...). Vale 7 dias. A página não mostra
// nada do que já está salvo além do nome, então quem pegar o link não vê
// CPF nem endereço de ninguém.
const PURPOSE = "client-self-form"
const LINK_TTL_MS = 7 * 24 * 60 * 60 * 1000

export async function createClientSelfFormLink(clientId: string): Promise<{ url: string }> {
  const session = await auth()
  if (!session?.user) throw new UserError("Não autenticado.")
  if (!(await can(session.user, "client.manage"))) {
    throw new UserError("Sem permissão para gerenciar clientes.")
  }

  const client = await clientRepository.findClientForSelfForm(clientId)
  if (!client) throw new UserError("Cliente não encontrado.")
  if (!(await can(session.user, "client.view.all")) && client.realtorId !== session.user.realtorId) {
    throw new UserError("Sem permissão para gerenciar este cliente.")
  }

  const token = createSignedToken(PURPOSE, client.id, LINK_TTL_MS)
  return { url: `${siteConfig.url}/cadastro/${token}` }
}

// Usado pela página pública: devolve só o id e o nome.
export async function readClientSelfFormToken(token: string) {
  const clientId = readSignedToken(PURPOSE, token)
  if (!clientId) return null
  const client = await clientRepository.findClientForSelfForm(clientId)
  return client ? { id: client.id, name: client.name } : null
}

const optionalText = (max: number) => z.string().trim().max(max).optional().default("")

const selfFormSchema = z.object({
  name: z.string().trim().min(2, "Informe seu nome.").max(120),
  email: z.union([z.email("E-mail inválido."), z.literal("")]).optional().default(""),
  cpf: z
    .string()
    .optional()
    .default("")
    .refine((value) => !value || value.replace(/\D/g, "").length === 11, "CPF deve ter 11 números."),
  rg: optionalText(20),
  birthDate: z
    .string()
    .optional()
    .default("")
    .refine((value) => {
      if (!value) return true
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
      const date = new Date(`${value}T00:00:00.000Z`)
      return !Number.isNaN(date.getTime()) && date.getUTCFullYear() >= 1900 && date.getTime() <= Date.now()
    }, "Data de nascimento inválida."),
  profession: optionalText(80),
  maritalStatus: z.union([z.enum(CLIENT_MARITAL_STATUS_OPTIONS), z.literal("")]).optional().default(""),
  zipCode: z
    .string()
    .optional()
    .default("")
    .refine((value) => !value || value.replace(/\D/g, "").length === 8, "CEP deve ter 8 números."),
  street: optionalText(150),
  number: optionalText(20),
  cityId: optionalText(40),
  // Campo escondido: gente de verdade não preenche.
  website: z.string().optional(),
})

export type ClientSelfFormState = {
  status: "idle" | "success" | "error"
  message?: string
}

function formatCpf(value: string) {
  const digits = value.replace(/\D/g, "")
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`
}

export async function submitClientSelfForm(token: string, input: unknown): Promise<ClientSelfFormState> {
  const ip = await getClientIp()
  if (await isRateLimited(`client-self-form:${ip}`, { maxAttempts: 10, windowMs: 10 * 60 * 1000 })) {
    return { status: "error", message: "Muitas tentativas. Aguarde alguns minutos e tente de novo." }
  }

  const clientId = readSignedToken(PURPOSE, token)
  const client = clientId ? await clientRepository.findClientForSelfForm(clientId) : null
  if (!client) {
    return { status: "error", message: "Este link venceu. Peça um novo ao seu corretor." }
  }

  const parsed = selfFormSchema.safeParse(input)
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message ?? "Verifique os dados informados." }
  }
  const data = parsed.data
  if (data.website) return { status: "success" }

  // Só grava o que a pessoa preencheu: campo em branco não apaga o que o
  // corretor já tinha cadastrado.
  const update: Prisma.ClientUpdateInput = { name: data.name }
  if (data.email) update.email = data.email
  if (data.cpf) update.cpf = formatCpf(data.cpf)
  if (data.rg) update.rg = data.rg
  if (data.birthDate) update.birthDate = new Date(`${data.birthDate}T00:00:00.000Z`)
  if (data.profession) update.profession = data.profession
  if (data.maritalStatus) update.maritalStatus = data.maritalStatus
  if (data.zipCode) update.zipCode = data.zipCode.replace(/\D/g, "")
  if (data.street) update.street = data.street
  if (data.number) update.number = data.number
  if (data.cityId) update.city = { connect: { id: data.cityId } }

  try {
    await clientRepository.updateClientSelfData(client.id, update)
  } catch (error) {
    console.error("submitClientSelfForm failed", error)
    return { status: "error", message: "Não foi possível salvar. Tente de novo em instantes." }
  }

  await notificationService.notifyClientSelfUpdate({ name: data.name, realtorId: client.realtorId })
  revalidatePath("/admin/clientes")
  return { status: "success", message: "Dados enviados! Obrigado." }
}
