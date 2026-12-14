import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { calendarDate } from "@/lib/calendar"
import { todayYmd } from "@/lib/coaching/dates"
import { getCollections, type CollectionItem } from "@/lib/finance/collections"
import { botGuard, isYmd } from "@/lib/integrations/bot"

export const dynamic = "force-dynamic"

const STEPS = ["PRE", "DUE", "LATE", "REACTIVATE", "PROMISE"]
const KINDS = ["RENEWAL", "BALANCE", "PT"]
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "")

const slim = (i: CollectionItem) => ({
  id: i.id, clientId: i.clientId, name: i.name, phone: i.phone, kind: i.kind, area: i.area, step: i.step, cycleKey: i.cycleKey,
  plan: i.plan, dueDate: i.dueDate, daysLeft: i.daysLeft, amount: i.amount, currency: i.currency, standby: i.standby,
  promiseDate: i.promiseDate, lastContact: i.lastContact, classesLeft: i.classesLeft, message: i.message,
})

/**
 * GET /api/integrations/cobranza — la Cobranza de hoy para Fortia Chats (solo la ve Luis en la bandeja):
 * mismas reglas y registros que /finances/cobranza. `items` = escribir hoy, `waiting` = prometieron pagar más adelante,
 * `contacted` = ya se les escribió y no han pagado. Cada uno con su mensaje de WhatsApp ya escrito.
 */
export async function GET(req: Request) {
  const denied = botGuard(req)
  if (denied) return denied
  const c = await getCollections()
  return NextResponse.json({
    today: c.today,
    items: c.items.map(slim),
    waiting: c.waiting.map(slim),
    contacted: c.contacted.map(slim),
    noPhone: c.noPhone.length,
    totalActive: c.totalActive,
  })
}

/**
 * POST /api/integrations/cobranza — lo que Luis marca desde Fortia Chats; queda en Cobranza igual que en la app.
 * Body: { action: "record", clientId, kind, step, cycleKey, outcome: SENT|PROMISED|DISMISSED, promiseDate?, by }
 *     | { action: "noRenew", clientId, dueDate, by }
 */
export async function POST(req: Request) {
  const denied = botGuard(req)
  if (denied) return denied
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const clientId = str(body.clientId)
  const by = `${str(body.by).slice(0, 40) || "Bandeja"} (Fortia Chats)`
  if (!clientId || !(await prisma.client.count({ where: { id: clientId } }))) return NextResponse.json({ error: "No existe" }, { status: 404 })

  if (body.action === "record") {
    const cycleKey = str(body.cycleKey), kind = str(body.kind), step = str(body.step), outcome = str(body.outcome)
    if (!cycleKey || !KINDS.includes(kind) || !STEPS.includes(step) || !["SENT", "PROMISED", "DISMISSED"].includes(outcome)) {
      return NextResponse.json({ error: "Datos no válidos" }, { status: 400 })
    }
    const promise = outcome === "PROMISED" ? str(body.promiseDate) : ""
    if (outcome === "PROMISED" && (!isYmd(promise) || promise <= todayYmd())) {
      return NextResponse.json({ error: "Elige una fecha futura para la promesa de pago" }, { status: 400 })
    }
    const data = { outcome, promiseDate: promise ? calendarDate(promise) : null, createdByName: by, at: new Date() }
    await prisma.followUp.upsert({
      where: { clientId_kind_step_cycleKey: { clientId, kind, step, cycleKey } },
      create: { clientId, kind, step, cycleKey, ...data },
      update: data,
    })
    return NextResponse.json({ ok: true })
  }

  // Mismo dato que el botón "No renueva" de Cobranza
  if (body.action === "noRenew") {
    const yearMonth = str(body.dueDate).slice(0, 7)
    if (!/^\d{4}-\d{2}$/.test(yearMonth)) return NextResponse.json({ error: "Datos no válidos" }, { status: 400 })
    await prisma.renewalProjectionSkip.upsert({ where: { clientId_yearMonth: { clientId, yearMonth } }, create: { clientId, yearMonth }, update: {} })
    return NextResponse.json({ ok: true })
  }

  return NextResponse.json({ error: "Acción no válida" }, { status: 400 })
}
