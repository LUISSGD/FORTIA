import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { calendarDate } from "@/lib/calendar"
import { getNutritionPlans, NUTRITION_TYPES, nutritionEndFrom } from "@/lib/coaching/nutrition-plans"
import { botGuard, isYmd } from "@/lib/integrations/bot"
import { getNutritionChecks, NUTRITION_FINDINGS, TRAINING_ACTIONS } from "@/lib/coaching/nutrition-checks"

export const dynamic = "force-dynamic"

/**
 * GET /api/integrations/nutrition — planes de nutrición por fecha de fin, para la pestaña "Nutrición" de
 * "Programas por vencer" en Fortia Chats (bandeja del bot). Mismos datos que Vencimientos → Nutrición:
 * el plan más reciente de cada cliente (vigente o vencido hace ≤60 días), con el celular para abrir su chat
 * y sus controles de nutrición (`checks`, del más reciente al más antiguo; registrar en /api/integrations/nutrition/checks).
 * POST: registrar un plan nuevo o cambiar las fechas de uno (ver abajo).
 */
export async function GET(req: Request) {
  const denied = botGuard(req)
  if (denied) return denied

  const plans = await getNutritionPlans()
  const phones = await prisma.client.findMany({
    where: { id: { in: plans.map((p) => p.clientId) } },
    select: { id: true, phone: true },
  })
  const phoneById = new Map(phones.map((c) => [c.id, c.phone]))
  const checks = await getNutritionChecks(plans.map((p) => p.clientId))

  return NextResponse.json({
    types: NUTRITION_TYPES.map((t) => ({ key: t.key, label: t.label, months: t.months })),
    findings: NUTRITION_FINDINGS,
    actions: TRAINING_ACTIONS,
    plans: plans.map((p) => ({
      planId: p.planId,
      clientId: p.clientId,
      name: p.name,
      phone: phoneById.get(p.clientId) ?? null,
      trainer: p.trainer,
      type: p.type,
      start: p.start,
      end: p.end,
      daysLeft: p.daysLeft,
      standby: p.standby,
      checks: checks.get(p.clientId) ?? [],
    })),
  })
}

const str = (v: unknown, max = 80) => (typeof v === "string" ? v.trim().slice(0, max) : "")
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status })

/**
 * POST /api/integrations/nutrition — desde Fortia Chats, igual que la ficha → Plan y membresía → Plan de nutrición.
 * Registrar: { clientId, type, start?, end?, by } (sin fin = inicio + duración del tipo). Un plan nuevo reemplaza al anterior en Vencimientos.
 * Cambiar: { planId, type?, start?, end?, by } (start "" = sin inicio; sin fin = inicio + duración).
 */
export async function POST(req: Request) {
  const denied = botGuard(req)
  if (denied) return denied
  const body = await req.json().catch(() => ({}))
  const by = str(body.by, 40) || "Fortia Chats"
  const planId = str(body.planId)

  const current = planId ? await prisma.nutritionPlan.findUnique({ where: { id: planId }, select: { id: true, type: true, notes: true } }) : null
  if (planId && !current) return bad("Ese plan ya no existe. Actualiza la lista.", 404)
  const clientId = str(body.clientId)
  if (!planId) {
    if (!clientId) return bad("Elige al alumno")
    const client = await prisma.client.findUnique({ where: { id: clientId }, select: { id: true } })
    if (!client) return bad("No encontré a ese alumno en la app", 404)
  }

  const t = NUTRITION_TYPES.find((x) => x.key === (body.type ?? current?.type))
  if (!t) return bad("Elige el tipo de plan")
  const start = isYmd(body.start) ? body.start : null
  const end = isYmd(body.end) ? body.end : start ? nutritionEndFrom(start, t.months) : null
  if (!end) return bad("Pon la fecha de inicio o la de fin")
  if (start && end < start) return bad("El fin no puede ser antes del inicio")
  const data = { type: t.key, nutritionStart: start ? calendarDate(start) : null, nutritionEnd: calendarDate(end) }

  if (current) {
    const note = `Fechas cambiadas por ${by} (Fortia Chats)`
    await prisma.nutritionPlan.update({ where: { id: current.id }, data: { ...data, notes: [current.notes, note].filter(Boolean).join(" · ").slice(-300) } })
    return NextResponse.json({ ok: true, planId: current.id, start, end })
  }
  const plan = await prisma.nutritionPlan.create({ data: { ...data, clientId, notes: `Registrado por ${by} (Fortia Chats)` } })
  return NextResponse.json({ ok: true, planId: plan.id, start, end })
}
