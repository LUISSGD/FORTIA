import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { botGuard } from "@/lib/integrations/bot"
import { createNutritionCheck, getNutritionChecks, reviewNutritionCheck } from "@/lib/coaching/nutrition-checks"

export const dynamic = "force-dynamic"

const str = (v: unknown, max = 80) => (typeof v === "string" ? v.trim().slice(0, max) : "")
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status })

/** GET /api/integrations/nutrition/checks?clientId= — todos los controles de nutrición del alumno (Fortia Chats). */
export async function GET(req: Request) {
  const denied = botGuard(req)
  if (denied) return denied
  const clientId = new URL(req.url).searchParams.get("clientId") ?? ""
  if (!clientId) return bad("Falta el alumno")
  return NextResponse.json({ checks: (await getNutritionChecks([clientId])).get(clientId) ?? [] })
}

/**
 * POST /api/integrations/nutrition/checks — desde Fortia Chats:
 * Registrar control: { clientId, date, weight?, bodyFat?, muscleMass?, findings?, comment?, trainingAction?, by }
 * Marcar revisado por el entrenador: { checkId, review: true, note?, by }
 * Borrar (registrado por error): { checkId, delete: true, by }
 */
export async function POST(req: Request) {
  const denied = botGuard(req)
  if (denied) return denied
  const body = await req.json().catch(() => ({}))
  const by = str(body.by, 40) || "Fortia Chats"
  const checkId = str(body.checkId)
  if (checkId && body.review) {
    if (!(await reviewNutritionCheck(checkId, by, body.note))) return bad("Ese control ya no existe. Actualiza la lista.", 404)
    return NextResponse.json({ ok: true })
  }
  if (checkId && body.delete) {
    await prisma.nutritionCheck.deleteMany({ where: { id: checkId } })
    console.log(`[nutrición] control ${checkId} borrado por ${by} (Fortia Chats)`)
    return NextResponse.json({ ok: true })
  }
  const clientId = str(body.clientId)
  if (!clientId) return bad("Elige al alumno")
  const r = await createNutritionCheck(clientId, body, `${by} (Fortia Chats)`)
  if ("error" in r) return bad(r.error)
  return NextResponse.json({ ok: true, id: r.id })
}
