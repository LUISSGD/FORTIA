import { addDaysYmd, diffDaysYmd } from "./dates"

// Riesgo de no renovar según la asistencia. Reglas puras, sin base de datos.
//
// Los entrenadores solo marcan a quien vino, así que una falta se deduce. Para no confundir "no vino" con
// "nadie marcó", solo cuentan los días con registro (`registeredDays`): si un día nadie marcó, ese día no existe.
// Los umbrales son un punto de partida: ajustarlos cuando haya meses de datos cruzados con quién renovó.

/** Marcas mínimas para dar un día por registrado (una o dos sueltas no describen el día). */
export const MIN_MARKS = 3
/** Días con registro que hacen falta para opinar de un alumno. */
export const MIN_OBSERVED = 6
const AWAY_HIGH = 10
const AWAY_MID = 6
/** Días con registro que deben haber pasado sin verlo, para que la ausencia sea creíble. */
const AWAY_HIGH_SEEN = 5
const AWAY_MID_SEEN = 3
const RECENT_DAYS = 14
const BEFORE_DAYS = 28
const ENDS_SOON = 15
/** El gimnasio abre de lunes a sábado: para pasar "vino k de n días con registro" a veces por semana. */
const OPEN_DAYS = 6

export type RiskLevel = "HIGH" | "MID" | "OK" | "LEARNING" | "EXPIRED"

export type Assessment = {
  level: RiskLevel
  reasons: string[]
  /** Días sin venir, contados desde su última visita o desde que se le observa */
  daysAway: number
  /** Veces por semana: últimas 2 semanas y las 4 anteriores (null = faltan días con registro) */
  recentRate: number | null
  beforeRate: number | null
}

/** Días anteriores a hoy con registro suficiente, en orden. */
export function registeredDays(marksByDay: ReadonlyMap<string, number>, today: string): string[] {
  return [...marksByDay].filter(([d, n]) => d < today && n >= MIN_MARKS).map(([d]) => d).sort()
}

/** Días de lunes a sábado sin registro, desde que se empezó a marcar (últimos `span` días). Puede ser un feriado. */
export function missingDays(registered: string[], today: string, span = 14): string[] {
  if (!registered.length) return []
  const have = new Set(registered)
  return Array.from({ length: span }, (_, i) => addDaysYmd(today, i - span))
    .filter((d) => d > registered[0] && !have.has(d) && new Date(`${d}T12:00:00Z`).getUTCDay() !== 0)
}

/**
 * Desde cuándo se puede esperar que venga: su alta o, si es un ex alumno que volvió (sin visitas antes de su
 * membresía actual), el inicio de esa membresía. Una renovación no reinicia la cuenta.
 */
export function observedSince(createdOn: string, membershipStart: string | null, visits: string[]): string {
  if (!membershipStart || membershipStart <= createdOn || visits.some((v) => v < membershipStart)) return createdOn
  return membershipStart
}

function weeklyRate(visits: Set<string>, days: string[], min: number): number | null {
  if (days.length < min) return null
  return (days.filter((d) => visits.has(d)).length / days.length) * OPEN_DAYS
}

const times = (n: number) => { const r = Math.round(n); return r === 0 ? "casi nunca" : r === 1 ? "1 vez por semana" : `${r} veces por semana` }

export function assessAttendance(i: { today: string; visits: string[]; registered: string[]; since: string; daysLeft: number | null }): Assessment {
  const visits = new Set(i.visits)
  const last = i.visits.reduce<string | null>((a, b) => (!a || b > a ? b : a), null)
  const observed = i.registered.filter((d) => d >= i.since)
  // La ausencia cuenta, como mucho, desde el primer día observado: antes no se sabe si venía
  const start = observed[0] ?? i.today
  const daysAway = last === i.today ? 0 : Math.max(0, diffDaysYmd(i.today, last && last > start ? last : start))
  const missed = observed.filter((d) => !last || d > last).length

  const recentFrom = addDaysYmd(i.today, -RECENT_DAYS)
  const beforeFrom = addDaysYmd(recentFrom, -BEFORE_DAYS)
  const recentRate = weeklyRate(visits, observed.filter((d) => d >= recentFrom), 6)
  const beforeRate = weeklyRate(visits, observed.filter((d) => d >= beforeFrom && d < recentFrom), 8)
  const base = { daysAway, recentRate, beforeRate }

  if (i.daysLeft !== null && i.daysLeft < 0) return { ...base, level: "EXPIRED", reasons: [] }
  if (observed.length < MIN_OBSERVED) return { ...base, level: "LEARNING", reasons: [] }

  const reasons: string[] = []
  const longAway = daysAway >= AWAY_HIGH && missed >= AWAY_HIGH_SEEN
  if (longAway || (daysAway >= AWAY_MID && missed >= AWAY_MID_SEEN)) {
    reasons.push(last && last >= start ? `No viene hace ${daysAway} días` : `No se le ha visto en ${daysAway} días`)
  }
  if (recentRate !== null && beforeRate !== null && beforeRate >= 1.5 && recentRate <= beforeRate / 2) {
    reasons.push(`Venía ${times(beforeRate)} y ahora ${times(recentRate)}`)
  } else if (!reasons.length && recentRate !== null && recentRate < 1 && diffDaysYmd(i.today, start) >= RECENT_DAYS) {
    reasons.push("Viene menos de 1 vez por semana")
  }
  if (!reasons.length) return { ...base, level: "OK", reasons }

  const endsSoon = i.daysLeft !== null && i.daysLeft <= ENDS_SOON
  if (endsSoon) reasons.push(i.daysLeft === 0 ? "Su plan vence hoy" : i.daysLeft === 1 ? "Su plan vence mañana" : `Su plan vence en ${i.daysLeft} días`)
  return { ...base, level: longAway || endsSoon ? "HIGH" : "MID", reasons }
}

/** Mensaje para retomar el contacto. No cobra ni menciona la renovación: primero, que vuelva. */
export function comebackMessage(name: string, a: Pick<Assessment, "daysAway">): string {
  const first = name.trim().split(/\s+/)[0]
  return a.daysAway >= AWAY_MID
    ? `Hola ${first} 👋 Te escribo de FORTIA. Estos días no te hemos visto por el gimnasio y queremos saber si todo está bien. ¿Te ayudamos a acomodar tus horarios o tu rutina para que retomes esta semana?`
    : `Hola ${first} 👋 Te escribo de FORTIA. ¿Cómo te estás sintiendo con tu entrenamiento? Si algo de tu rutina o de tus horarios no te está acomodando, cuéntanos y lo ajustamos contigo.`
}
