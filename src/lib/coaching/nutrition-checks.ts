import { prisma } from "@/lib/prisma"
import { calendarDate, calendarYmd } from "@/lib/calendar"
import { NUTRITION_FINDINGS, TRAINING_ACTIONS, delta, needsTrainerReview } from "./nutrition-check-rules"

export * from "./nutrition-check-rules"

// Controles de nutrición: registrar, listar (con el cambio respecto al control anterior) y marcar revisado.

export type NutritionCheckRow = {
  id: string
  date: string
  weight: number | null
  bodyFat: number | null
  muscleMass: number | null
  /** Cambio respecto al control anterior del mismo alumno (null si falta el dato en alguno de los dos). */
  change: { weight: number | null; bodyFat: number | null; muscleMass: number | null }
  findings: string[]
  comment: string | null
  trainingAction: string
  needsReview: boolean
  createdBy: string | null
  reviewedBy: string | null
  reviewedAt: string | null
  reviewNote: string | null
}

const SELECT = { id: true, clientId: true, date: true, weight: true, bodyFat: true, muscleMass: true, findings: true, comment: true, trainingAction: true, createdBy: true, reviewedBy: true, reviewedAt: true, reviewNote: true, createdAt: true } as const

/** Controles de varios alumnos, del más reciente al más antiguo, agrupados por alumno. */
export async function getNutritionChecks(clientIds: string[]): Promise<Map<string, NutritionCheckRow[]>> {
  const out = new Map<string, NutritionCheckRow[]>()
  if (!clientIds.length) return out
  const rows = await prisma.nutritionCheck.findMany({ where: { clientId: { in: clientIds } }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], select: SELECT })
  for (const r of rows) {
    const list = out.get(r.clientId) ?? []
    list.push({
      id: r.id, date: calendarYmd(r.date), weight: r.weight, bodyFat: r.bodyFat, muscleMass: r.muscleMass,
      change: { weight: null, bodyFat: null, muscleMass: null },
      findings: r.findings, comment: r.comment, trainingAction: r.trainingAction,
      needsReview: needsTrainerReview(r), createdBy: r.createdBy, reviewedBy: r.reviewedBy,
      reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null, reviewNote: r.reviewNote,
    })
    out.set(r.clientId, list)
  }
  for (const list of out.values()) {
    // El "anterior" con dato de cada medida (si un control no tiene peso, se compara con el último que sí tenga)
    list.forEach((c, i) => {
      const prev = (k: "weight" | "bodyFat" | "muscleMass") => list.slice(i + 1).find((p) => p[k] != null)?.[k] ?? null
      c.change = { weight: delta(c.weight, prev("weight")), bodyFat: delta(c.bodyFat, prev("bodyFat")), muscleMass: delta(c.muscleMass, prev("muscleMass")) }
    })
  }
  return out
}

const num = (v: unknown, min: number, max: number) => {
  if (v === null || v === undefined || v === "") return null
  const n = Number(String(v).replace(",", "."))
  return Number.isFinite(n) && n >= min && n <= max ? Math.round(n * 10) / 10 : undefined
}
const isYmd = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)

/** Valida y guarda un control. Devuelve { error } con un mensaje para mostrar, o { id }. */
export async function createNutritionCheck(clientId: string, body: Record<string, unknown>, by: string): Promise<{ error: string } | { id: string }> {
  if (!isYmd(body.date)) return { error: "Pon la fecha del control" }
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" })
  if (body.date > today) return { error: "La fecha del control no puede ser futura" }
  const weight = num(body.weight, 20, 300)
  const bodyFat = num(body.bodyFat, 2, 70)
  const muscleMass = num(body.muscleMass, 5, 150)
  if (weight === undefined) return { error: "Revisa el peso (kg)" }
  if (bodyFat === undefined) return { error: "Revisa el % de grasa" }
  if (muscleMass === undefined) return { error: "Revisa la masa muscular (kg)" }
  const valid = new Set<string>(NUTRITION_FINDINGS.map((f) => f.key))
  const findings = [...new Set(Array.isArray(body.findings) ? body.findings.filter((f): f is string => typeof f === "string" && valid.has(f)) : [])]
  const comment = typeof body.comment === "string" ? body.comment.trim().slice(0, 1000) || null : null
  const action = TRAINING_ACTIONS.find((a) => a.key === body.trainingAction)?.key ?? "MANTENER"
  if (!findings.length && !comment && weight === null && bodyFat === null && muscleMass === null) return { error: "Agrega al menos un comentario, un hallazgo o una medida" }
  const client = await prisma.client.findUnique({ where: { id: clientId }, select: { id: true } })
  if (!client) return { error: "No encontré a ese alumno en la app" }
  const row = await prisma.nutritionCheck.create({
    data: { clientId, date: calendarDate(body.date), weight, bodyFat, muscleMass, findings, comment, trainingAction: action, createdBy: by.slice(0, 60) },
  })
  return { id: row.id }
}

/** El entrenador marca el control como revisado (con una nota opcional: "le cambié la rutina", etc.). */
export async function reviewNutritionCheck(checkId: string, by: string, note: unknown) {
  const reviewNote = typeof note === "string" ? note.trim().slice(0, 500) || null : null
  const r = await prisma.nutritionCheck.updateMany({ where: { id: checkId }, data: { reviewedBy: by.slice(0, 60), reviewedAt: new Date(), reviewNote } })
  return r.count > 0
}
