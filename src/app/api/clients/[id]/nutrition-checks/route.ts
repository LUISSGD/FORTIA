import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"
import { jsonError } from "@/lib/coaching/auth"
import { createNutritionCheck, getNutritionChecks, reviewNutritionCheck } from "@/lib/coaching/nutrition-checks"

type Ctx = { params: Promise<{ id: string }> }

/** Admin, entrenadores y nutricionista. Registrar y borrar: admin y nutricionista (y entrenadores, que a veces lo apuntan por ella). */
async function staff() {
  const session = await auth()
  const role = session?.user?.role as string | undefined
  if (!session?.user) return { error: jsonError("No autorizado", 401) } as const
  if (role !== "ADMIN" && role !== "TRAINER" && role !== "NUTRITIONIST") return { error: jsonError("Sin permisos", 403) } as const
  return { name: session.user.name || session.user.email || role, role } as const
}

/** Controles de nutrición del alumno, del más reciente al más antiguo. */
export async function GET(_req: Request, { params }: Ctx) {
  const g = await staff()
  if ("error" in g) return g.error
  const { id } = await params
  return NextResponse.json({ checks: (await getNutritionChecks([id])).get(id) ?? [] })
}

/** Registra un control: { date, weight?, bodyFat?, muscleMass?, findings?, comment?, trainingAction? } */
export async function POST(req: Request, { params }: Ctx) {
  const g = await staff()
  if ("error" in g) return g.error
  const { id } = await params
  const r = await createNutritionCheck(id, await req.json().catch(() => ({})), g.name)
  if ("error" in r) return jsonError(r.error)
  return NextResponse.json({ id: r.id })
}

/** El entrenador marca un control como revisado: { checkId, note? } */
export async function PATCH(req: Request, { params }: Ctx) {
  const g = await staff()
  if ("error" in g) return g.error
  const { id } = await params
  const body = await req.json().catch(() => ({}))
  const check = await prisma.nutritionCheck.findFirst({ where: { id: String(body.checkId ?? ""), clientId: id }, select: { id: true } })
  if (!check) return jsonError("Ese control ya no existe", 404)
  await reviewNutritionCheck(check.id, g.name, body.note)
  return NextResponse.json({ ok: true })
}

/** Borra un control registrado por error. ?checkId= */
export async function DELETE(req: Request, { params }: Ctx) {
  const g = await staff()
  if ("error" in g) return g.error
  const { id } = await params
  const checkId = new URL(req.url).searchParams.get("checkId") ?? ""
  await prisma.nutritionCheck.deleteMany({ where: { id: checkId, clientId: id } })
  return NextResponse.json({ ok: true })
}
