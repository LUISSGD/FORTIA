import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { calendarYmd } from "@/lib/calendar"
import { getClientsOverview } from "@/lib/coaching/stats"
import { membershipInfo } from "@/lib/coaching/personal-training"
import { botGuard } from "@/lib/integrations/bot"
import { normalizePhone } from "@/lib/phone"

export const dynamic = "force-dynamic"

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "")
const fullName = (c: { firstName: string; lastName: string }) => `${c.firstName} ${c.lastName}`.trim()

/**
 * GET /api/integrations/clients — todos los clientes con sus datos básicos, para la pantalla "👥 Clientes" de Fortia Chats.
 * Sin montos (la ven también los entrenadores). Membresía: en parejas, la de la ficha principal.
 * `status`: ACTIVE (activo), STANDBY (inactivo / stand-by). Programa = rutina vigente según Coaching.
 */
export async function GET(req: Request) {
  const denied = botGuard(req)
  if (denied) return denied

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

  const rows = clients.map((c) => {
    const o = byId.get(c.id)
    const m = membershipInfo(c.partnerOf ?? c)
    const phone = normalizePhone(c.phone)
    return {
      clientId: c.id,
      name: fullName(c),
      phone: c.phone,
      phoneOk: !!phone,
      email: c.email,
      dni: c.dni,
      birthDate: c.birthDate ? calendarYmd(c.birthDate) : null,
      trainer: c.trainer ?? c.partnerOf?.trainer ?? null,
      status: c.isActive ? "ACTIVE" : "STANDBY",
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

  return NextResponse.json({ clients: rows })
}

/**
 * POST /api/integrations/clients — guarda el celular (WhatsApp) de un cliente desde Fortia Chats.
 * Body: { clientId, phone, by }. Mismas reglas que "Agregar celular" de Cobranza (normalizePhone).
 * Si el número ya está en otra ficha, responde 409 con su nombre, salvo `force: true` (parejas que comparten celular).
 */
export async function POST(req: Request) {
  const denied = botGuard(req)
  if (denied) return denied
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const clientId = str(body.clientId)
  const phone = normalizePhone(str(body.phone))
  if (!phone) return NextResponse.json({ error: "Celular no válido: 9 dígitos que empiezan con 9, o + y código de país" }, { status: 400 })
  const client = await prisma.client.findUnique({ where: { id: clientId }, select: { id: true } })
  if (!client) return NextResponse.json({ error: "No existe ese cliente" }, { status: 404 })

  if (body.force !== true) {
    const others = await prisma.client.findMany({ where: { phone: { not: null }, id: { not: clientId } }, select: { firstName: true, lastName: true, phone: true } })
    const same = others.find((c) => normalizePhone(c.phone) === phone)
    if (same) return NextResponse.json({ error: `Ese número ya está en la ficha de ${fullName(same)}`, existing: fullName(same) }, { status: 409 })
  }

  await prisma.client.update({ where: { id: clientId }, data: { phone } })
  console.log(`[integrations/clients] celular actualizado por ${str(body.by).slice(0, 40) || "Fortia Chats"}`)
  return NextResponse.json({ ok: true, phone })
}
