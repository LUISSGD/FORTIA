import { prisma } from "@/lib/prisma"
import { calendarDate, calendarYmd } from "@/lib/calendar"
import { normalizePhone } from "@/lib/phone"
import { whatsappUrl } from "@/lib/utils"
import { addDaysYmd, diffDaysYmd, todayYmd, toYmd, weekdayYmd, weekStartYmd } from "./dates"
import { attendedPtDates, membershipInfo, VISIBLE_SESSIONS } from "./personal-training"
import { assessAttendance, comebackMessage, missingDays, observedSince, registeredDays, type RiskLevel } from "./attendance-rules"

// Asistencia al gimnasio: los entrenadores marcan a quien vieron (GymVisit). También cuentan como visita las clases
// personalizadas y grupales marcadas "asistió" y los entrenamientos que el alumno completó en su app.

/** Hasta cuántos días atrás se puede marcar o corregir. */
export const MARK_BACK_DAYS = 7
const WINDOW_DAYS = 56
/** Días que se espera respuesta antes de volver a proponer a quien ya se le escribió. */
const CONTACT_WAIT_DAYS = 7
export const WEEKS_SHOWN = 6

const fullName = (c: { firstName: string; lastName: string }) => `${c.firstName.trim()} ${c.lastName.trim()}`.replace(/\s+\.$/, "").trim()

/** Días en que vino cada alumno desde `since`, de cualquier fuente. `marks` = solo lo marcado en Asistencia. */
async function loadVisits(ids: string[], since: string) {
  const [marks, pt, group, workouts] = await Promise.all([
    prisma.gymVisit.findMany({ where: { date: { gte: since } }, select: { clientId: true, date: true, markedByName: true } }),
    attendedPtDates(ids, since),
    prisma.attendance.findMany({ where: { clientId: { in: ids }, attended: true, date: { gte: calendarDate(since) } }, select: { clientId: true, date: true } }),
    prisma.workoutLog.findMany({ where: { clientId: { in: ids }, completedAt: { not: null }, date: { gte: since } }, select: { clientId: true, date: true } }),
  ])
  const all = new Map<string, Set<string>>(ids.map((id) => [id, new Set<string>()]))
  const auto = new Map<string, Set<string>>(ids.map((id) => [id, new Set<string>()])) // clases EP y grupales
  for (const [id, dates] of pt) for (const d of dates) { all.get(id)?.add(d); auto.get(id)?.add(d) }
  for (const g of group) { const d = g.date.toISOString().slice(0, 10); all.get(g.clientId)?.add(d); auto.get(g.clientId)?.add(d) }
  for (const w of workouts) all.get(w.clientId)?.add(w.date)
  for (const m of marks) all.get(m.clientId)?.add(m.date)
  return { marks, all, auto }
}

export type MarkRow = {
  id: string
  name: string
  trainer: string | null
  marked: boolean
  markedBy: string | null
  /** Ya cuenta como asistencia por una clase marcada: no hace falta marcarlo aquí */
  fromClass: boolean
  /** Tiene clase personalizada ese día y falta marcarla (descuenta del paquete, por eso no se marca sola) */
  pendingClass: boolean
  /** Suele venir ese día de la semana */
  usual: boolean
  daysSince: number | null
}

/** Lista para marcar la asistencia de un día. */
export async function getMarkList(date: string) {
  const today = todayYmd()
  const clients = await prisma.client.findMany({
    where: { isActive: true },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    select: { id: true, firstName: true, lastName: true, trainer: true, partnerOfId: true, partnerOf: { select: { trainer: true } } },
  })
  const since = addDaysYmd(date, -28)
  const [{ marks, all, auto }, pending] = await Promise.all([
    loadVisits(clients.map((c) => c.id), since),
    prisma.trainingSession.findMany({ where: { scheduledDate: calendarDate(date), attended: null, completedAt: null, ...VISIBLE_SESSIONS }, select: { plan: { select: { clientId: true } } } }),
  ])
  const pendingIds = new Set(pending.map((s) => s.plan.clientId))
  const onDate = new Map(marks.filter((m) => m.date === date).map((m) => [m.clientId, m.markedByName]))
  const weekday = weekdayYmd(date)

  const rows: MarkRow[] = clients.map((c) => {
    const dates = [...(all.get(c.id) ?? [])].filter((d) => d < date)
    const last = dates.reduce<string | null>((a, b) => (!a || b > a ? b : a), null)
    return {
      id: c.id,
      name: fullName(c),
      trainer: c.trainer ?? c.partnerOf?.trainer ?? null,
      marked: onDate.has(c.id),
      markedBy: onDate.get(c.id) ?? null,
      fromClass: auto.get(c.id)?.has(date) ?? false,
      pendingClass: pendingIds.has(c.partnerOfId ?? c.id),
      usual: dates.filter((d) => weekdayYmd(d) === weekday).length >= 2,
      daysSince: last ? diffDaysYmd(date, last) : null,
    }
  })
  return { date, today, days: Array.from({ length: MARK_BACK_DAYS + 1 }, (_, i) => addDaysYmd(today, -i)), rows }
}
export type MarkList = Awaited<ReturnType<typeof getMarkList>>

/** Día válido para marcar: hoy o hasta una semana atrás. Si no, null. */
export function markableDay(value: unknown): string | null {
  const today = todayYmd()
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  return value <= today && value >= addDaysYmd(today, -MARK_BACK_DAYS) ? value : null
}

/** Marca o desmarca que un alumno vino un día. La usan el panel del entrenador, el del admin y Fortia Chats. */
export async function setVisit(input: { clientId?: unknown; date?: unknown; attended?: unknown }, by: string | null): Promise<{ ok: true } | { error: string; status: number }> {
  const { clientId, attended } = input
  const date = markableDay(input.date)
  if (typeof clientId !== "string" || !clientId || typeof attended !== "boolean") return { error: "Datos inválidos", status: 400 }
  if (!date) return { error: `Solo se puede marcar hoy o hasta ${MARK_BACK_DAYS} días atrás`, status: 400 }
  if (!attended) {
    await prisma.gymVisit.deleteMany({ where: { clientId, date } })
    return { ok: true }
  }
  if (!(await prisma.client.findUnique({ where: { id: clientId }, select: { id: true } }))) return { error: "No existe ese alumno", status: 404 }
  // Si dos personas lo marcan a la vez, queda una sola visita
  await prisma.gymVisit.createMany({ data: [{ clientId, date, markedByName: by }], skipDuplicates: true })
  return { ok: true }
}

/** Anota que ya se le escribió a un alumno que dejó de venir. */
export async function addAttendanceContact(clientId: unknown, by: string | null): Promise<{ ok: true } | { error: string; status: number }> {
  if (typeof clientId !== "string" || !clientId || !(await prisma.client.findUnique({ where: { id: clientId }, select: { id: true } }))) return { error: "No existe ese alumno", status: 404 }
  await prisma.attendanceContact.create({ data: { clientId, createdByName: by } })
  return { ok: true }
}

const ORDER: Record<RiskLevel, number> = { HIGH: 0, MID: 1, OK: 2, LEARNING: 3, EXPIRED: 4 }

/** Asistencia y riesgo de no renovar de cada alumno activo (los que están en pausa no se evalúan). */
export async function getAttendanceBoard() {
  const today = todayYmd()
  const since = addDaysYmd(today, -WINDOW_DAYS)
  const membership = { membershipStart: true, membershipEnd: true, membershipPlan: { select: { name: true } } } as const
  const clients = await prisma.client.findMany({
    where: { isActive: true, OR: [{ coachingProfile: null }, { coachingProfile: { status: { not: "PAUSED" } } }] },
    select: {
      id: true, firstName: true, lastName: true, phone: true, trainer: true, createdAt: true, ...membership,
      partnerOf: { select: { trainer: true, ...membership } },
      attendanceContacts: { orderBy: { at: "desc" }, take: 1, select: { id: true, at: true, createdByName: true } },
    },
  })
  const { marks, all } = await loadVisits(clients.map((c) => c.id), since)

  const marksByDay = new Map<string, number>()
  for (const m of marks) marksByDay.set(m.date, (marksByDay.get(m.date) ?? 0) + 1)
  const registered = registeredDays(marksByDay, today)
  const withMarks = new Set(marks.map((m) => m.clientId))

  const thisWeek = weekStartYmd(today)
  const weeks = Array.from({ length: WEEKS_SHOWN }, (_, i) => addDaysYmd(thisWeek, (i - WEEKS_SHOWN + 1) * 7))
  const firstMark = marks.reduce<string | null>((a, m) => (!a || m.date < a ? m.date : a), null)

  const rows = clients.map((c) => {
    const visits = [...(all.get(c.id) ?? [])].sort()
    const last = visits.at(-1) ?? null
    const m = membershipInfo(c.partnerOf ?? c)
    const a = assessAttendance({ today, visits, registered, since: observedSince(toYmd(c.createdAt), m.start, visits), daysLeft: m.daysLeft })
    const contact = c.attendanceContacts[0]
    const contactYmd = contact ? calendarYmd(contact.at) : null
    // Vuelve a salir si pasó una semana y no regresó; si regresó, el contacto ya cumplió
    const waiting = !!contactYmd && diffDaysYmd(today, contactYmd) < CONTACT_WAIT_DAYS && (!last || last <= contactYmd)
    const phone = normalizePhone(c.phone)
    const name = fullName(c)
    return {
      id: c.id,
      name,
      trainer: c.trainer ?? c.partnerOf?.trainer ?? null,
      plan: m.planName,
      end: m.end,
      daysLeft: m.daysLeft,
      ...a,
      lastVisit: last,
      hasMarks: withMarks.has(c.id),
      weeks: weeks.map((w) => visits.filter((d) => d >= w && d < addDaysYmd(w, 7)).length),
      visits7: visits.filter((d) => d > addDaysYmd(today, -7)).length,
      visitedToday: last === today,
      contactedOn: waiting ? contactYmd : null,
      contactId: waiting ? contact.id : null,
      waUrl: phone ? whatsappUrl(phone, comebackMessage(name, a)) : null,
    }
  })
  rows.sort((a, b) => ORDER[a.level] - ORDER[b.level] || (a.level === "HIGH" || a.level === "MID" ? (a.daysLeft ?? 999) - (b.daysLeft ?? 999) || b.daysAway - a.daysAway : 0) || a.name.localeCompare(b.name))

  return { today, weeks, clients: rows, registered: registered.length, firstMark, missing: missingDays(registered, today) }
}
export type AttendanceBoard = Awaited<ReturnType<typeof getAttendanceBoard>>
export type AttendanceRow = AttendanceBoard["clients"][number]
