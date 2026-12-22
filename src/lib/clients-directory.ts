import { prisma } from "@/lib/prisma"
import { calendarYmd } from "@/lib/calendar"
import { getClientsOverview } from "@/lib/coaching/stats"
import { membershipInfo } from "@/lib/coaching/personal-training"
import { normalizePhone } from "@/lib/phone"

// Lista de clientes con sus datos básicos, sin montos. La usan "👥 Clientes" de Fortia Chats
// (/api/integrations/clients) y Coaching → Clientes, así las dos pantallas muestran siempre lo mismo.

const fullName = (c: { firstName: string; lastName: string }) => `${c.firstName} ${c.lastName}`.trim()

/** Membresía: en parejas, la de la ficha principal. `status`: ACTIVE (activo) o STANDBY (inactivo). Programa = rutina vigente según Coaching. */
export async function getClientsDirectory() {
  const plan = { select: { name: true } }
  const [clients, overview] = await Promise.all([
    prisma.client.findMany({
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      select: {
        id: true, firstName: true, lastName: true, phone: true, email: true, dni: true, birthDate: true, trainer: true, isActive: true, createdAt: true,
        membershipStart: true, membershipEnd: true, membershipPlan: plan,
        partnerOf: { select: { firstName: true, lastName: true, trainer: true, membershipStart: true, membershipEnd: true, membershipPlan: plan } },
        partner: { select: { firstName: true, lastName: true } },
      },
    }),
    getClientsOverview().catch(() => []),
  ])
  const byId = new Map(overview.map((o) => [o.id, o]))

  return clients.map((c) => {
    const o = byId.get(c.id)
    const m = membershipInfo(c.partnerOf ?? c)
    return {
      clientId: c.id,
      name: fullName(c),
      phone: c.phone,
      phoneOk: !!normalizePhone(c.phone),
      email: c.email,
      dni: c.dni,
      birthDate: c.birthDate ? calendarYmd(c.birthDate) : null,
      trainer: c.trainer ?? c.partnerOf?.trainer ?? null,
      status: c.isActive ? ("ACTIVE" as const) : ("STANDBY" as const),
      since: calendarYmd(c.createdAt),
      plan: m.planName,
      membershipEnd: m.end,
      membershipDaysLeft: m.daysLeft,
      program: o?.program?.name ?? null,
      programEnd: o?.program?.end ?? null,
      programDaysLeft: o?.program?.daysLeft ?? null,
      partner: c.partnerOf ? fullName(c.partnerOf) : c.partner ? fullName(c.partner) : null,
    }
  })
}

export type DirectoryClient = Awaited<ReturnType<typeof getClientsDirectory>>[number]

export type SavePhoneResult = { ok: true; phone: string } | { ok: false; status: number; error: string; existing?: string }

/**
 * Guarda el celular (WhatsApp) de un cliente. Mismas reglas que "Agregar celular" de Cobranza (normalizePhone).
 * Si el número ya está en otra ficha, devuelve 409 con su nombre, salvo `force` (parejas que comparten celular).
 */
export async function saveClientPhone(clientId: string, value: string, force = false): Promise<SavePhoneResult> {
  const phone = normalizePhone(value)
  if (!phone) return { ok: false, status: 400, error: "Celular no válido: 9 dígitos que empiezan con 9, o + y código de país" }
  const client = await prisma.client.findUnique({ where: { id: clientId }, select: { id: true } })
  if (!client) return { ok: false, status: 404, error: "No existe ese cliente" }

  if (!force) {
    const others = await prisma.client.findMany({ where: { phone: { not: null }, id: { not: clientId } }, select: { firstName: true, lastName: true, phone: true } })
    const same = others.find((c) => normalizePhone(c.phone) === phone)
    if (same) return { ok: false, status: 409, error: `Ese número ya está en la ficha de ${fullName(same)}`, existing: fullName(same) }
  }

  await prisma.client.update({ where: { id: clientId }, data: { phone } })
  return { ok: true, phone }
}
