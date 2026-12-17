import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireCoach, jsonError } from "@/lib/coaching/auth"
import { calendarDate } from "@/lib/calendar"
import { NUTRITION_TYPES, nutritionEndFrom } from "@/lib/coaching/nutrition-plans"

type Ctx = { params: Promise<{ id: string }> }
const YMD = /^\d{4}-\d{2}-\d{2}$/

/** Registra un plan de nutrición del cliente. Body: { type, start, end? } (sin fin = inicio + duración del tipo). */
export async function POST(req: Request, { params }: Ctx) {
  const guard = await requireCoach()
  if ("error" in guard) return guard.error
  const { id } = await params
  const body = await req.json().catch(() => ({}))
  const t = NUTRITION_TYPES.find((x) => x.key === body.type)
  if (!t) return jsonError("Tipo de plan no válido")
  const start = typeof body.start === "string" && YMD.test(body.start) ? body.start : null
  const end = typeof body.end === "string" && YMD.test(body.end) ? body.end : start ? nutritionEndFrom(start, t.months) : null
  if (!end) return jsonError("Pon la fecha de inicio o la de fin")
  if (start && end < start) return jsonError("El fin no puede ser antes del inicio")
  const plan = await prisma.nutritionPlan.create({
    data: { clientId: id, type: t.key, nutritionStart: start ? calendarDate(start) : null, nutritionEnd: calendarDate(end), notes: typeof body.notes === "string" ? body.notes.slice(0, 300) : null },
  })
  return NextResponse.json({ id: plan.id })
}

/** Borra un plan de nutrición registrado por error. ?planId= */
export async function DELETE(req: Request, { params }: Ctx) {
  const guard = await requireCoach()
  if ("error" in guard) return guard.error
  const { id } = await params
  const planId = new URL(req.url).searchParams.get("planId") ?? ""
  await prisma.nutritionPlan.deleteMany({ where: { id: planId, clientId: id } })
  return NextResponse.json({ ok: true })
}
