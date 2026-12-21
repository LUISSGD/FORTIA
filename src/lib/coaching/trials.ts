import { prisma } from "@/lib/prisma"
import { calendarDate, calendarYmd } from "@/lib/calendar"
import { TRAINERS } from "@/lib/trainers"
import { normalizePhone } from "@/lib/phone"

// Clases de prueba: un interesado (todavía no es cliente) con día, hora y entrenador.
// Las agendan el admin y el entrenador; aparecen en las agendas y en la pantalla Hoy.

export const TRIAL_STATUS: Record<string, string> = {
  SCHEDULED: "Agendada",
  ATTENDED: "Asistió",
  NO_SHOW: "No vino",
  CANCELLED: "Cancelada",
}

export type Trial = {
  id: string
  firstName: string
  lastName: string | null
  phone: string | null
  email: string | null
  dni: string | null
  goal: string | null
  notes: string | null
  date: string // YYYY-MM-DD
  startTime: string // HH:MM
  durationMin: number
  trainer: string | null
  status: string
  clientId: string | null
  /** Se inscribió: sí / no / todavía no se sabe */
  enrolled: boolean | null
  lostReason: string | null
  createdByName: string | null
}

type Row = Awaited<ReturnType<typeof prisma.trialClass.findFirst>>

export function serializeTrial(t: NonNullable<Row>): Trial {
  return {
    id: t.id, firstName: t.firstName, lastName: t.lastName, phone: t.phone, email: t.email, dni: t.dni, goal: t.goal, notes: t.notes,
    date: calendarYmd(t.trialDate), startTime: t.startTime, durationMin: t.durationMin, trainer: t.trainer, status: t.status,
    clientId: t.clientId, enrolled: t.clientId ? true : t.enrolled, lostReason: t.lostReason, createdByName: t.createdByName,
  }
}

/** Clases de prueba entre dos días (incluidos), sin las canceladas. */
export async function trialsBetween(fromYmd: string, toYmd: string) {
  const rows = await prisma.trialClass.findMany({
    where: { trialDate: { gte: calendarDate(fromYmd), lte: calendarDate(toYmd) }, status: { not: "CANCELLED" } },
    orderBy: [{ trialDate: "asc" }, { startTime: "asc" }],
  })
  return rows.map(serializeTrial)
}

const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null)

/** Valida los datos del formulario. Con `partial`, solo los campos enviados (para editar). */
export function parseTrialInput(body: Record<string, unknown>, partial = false) {
  const data: Record<string, unknown> = {}
  const has = (k: string) => k in body
  if (!partial || has("firstName")) {
    const firstName = text(body.firstName)
    if (!firstName) return { error: "El nombre es obligatorio" } as const
    data.firstName = firstName
  }
  for (const k of ["lastName", "phone", "email", "dni", "goal", "notes"]) if (!partial || has(k)) data[k] = text(body[k])
  if (!partial || has("date")) {
    const date = text(body.date)
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Elige el día de la clase" } as const
    data.trialDate = calendarDate(date)
  }
  if (!partial || has("startTime")) {
    const startTime = text(body.startTime)
    if (!startTime || !/^\d{2}:\d{2}$/.test(startTime)) return { error: "Elige la hora de la clase" } as const
    data.startTime = startTime
  }
  if (!partial || has("durationMin")) {
    const d = Math.round(Number(body.durationMin) || 60)
    data.durationMin = Math.min(240, Math.max(15, d))
  }
  if (!partial || has("trainer")) {
    const trainer = text(body.trainer)
    if (trainer && !TRAINERS.some((t) => t.name === trainer)) return { error: "Entrenador no válido" } as const
    data.trainer = trainer
  }
  if (has("status")) {
    const status = text(body.status)
    if (!status || !TRIAL_STATUS[status]) return { error: "Estado no válido" } as const
    data.status = status
    // Si no vino (o se deshizo la asistencia), no hay inscripción que registrar
    if (status !== "ATTENDED") { data.enrolled = null; data.lostReason = null }
  }
  if (has("enrolled")) {
    if (![true, false, null].includes(body.enrolled as boolean | null)) return { error: "Respuesta no válida" } as const
    data.enrolled = body.enrolled
    data.lostReason = body.enrolled === false ? text(body.lostReason)?.slice(0, 80) ?? null : null
    if (body.enrolled !== null) data.status = "ATTENDED"
  }
  return { data } as const
}

const tokens = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z ]/g, " ").split(" ").filter(Boolean)
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000)

/**
 * La ficha de cliente de quien vino a la clase de prueba: creada (o con su primer pago, `since`) entre 3 días antes y 45 después,
 * con el mismo celular o el mismo nombre. Con solo el primer nombre igual, dentro de 7 días.
 */
export function matchTrialClient<C extends { firstName: string; lastName: string; phone: string | null; since: string }>(
  t: { firstName: string; lastName: string | null; phone: string | null; date: string }, clients: C[],
): C | null {
  const name = tokens(`${t.firstName} ${t.lastName ?? ""}`), phone = normalizePhone(t.phone)
  return clients.find((c) => {
    const d = daysBetween(c.since, t.date)
    if (d < -3 || d > 45) return false
    const own = tokens(`${c.firstName} ${c.lastName}`)
    return (!!phone && phone === normalizePhone(c.phone)) || (name.length > 1 && name.every((x) => own.includes(x))) || (own[0] === name[0] && d <= 7)
  }) ?? null
}
