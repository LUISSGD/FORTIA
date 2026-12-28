import { diffDaysYmd } from "@/lib/coaching/dates"
import type { Currency } from "./renewals"

// Reglas de Renovaciones (funciones puras, sin base de datos): las usan el servidor y la pantalla.

/** Días de gracia: renovar hasta 3 días después de vencer cuenta como "a tiempo". */
export const GRACE_DAYS = 3
/** Pasados 30 días sin renovar (o en stand-by, o marcado "no renueva") se da por perdido. */
export const LOST_DAYS = 30

export type RenewalStatus = "early" | "on_time" | "late" | "upcoming" | "overdue" | "lost"
export type CycleKind = "MEMBERSHIP" | "PT"

export type RenewalCycle = {
  id: string
  clientId: string
  name: string
  trainer: string
  kind: CycleKind
  plan: string
  start: string
  end: string
  paidOn: string
  amount: number
  currency: Currency
  /** En soles (dólares × tipo de cambio del mes actual), para sumar */
  amountPen: number
  status: RenewalStatus
  /** Días entre el fin del plan y el pago de la renovación (negativo = renovó antes de vencer). */
  gapDays: number | null
  /** Días desde que venció (sin renovar) o que faltan para vencer (negativo). */
  daysSinceEnd: number
  next: { plan: string; kind: CycleKind; paidOn: string; amount: number; currency: Currency; amountPen: number; change: "same" | "up" | "down" | "switch" } | null
  skipped: boolean
  skipReason: string | null
  /** Dijo que renueva después: día en que prometió pagar */
  promise: string | null
  /** Último día en que se le escribió por esta renovación */
  lastContact: string | null
  /** Cómo se registra en Cobranza (las dos pantallas comparten el seguimiento) */
  track: { kind: "RENEWAL" | "PT"; key: string }
  /** Conversación a mitad del plan: si está contento y qué dijo */
  mid: { ok: boolean; note: string | null } | null
  /** Día en que dijo que lo estaba pensando (10 días antes) */
  thinkingOn: string | null
  phone: string | null
  planId: string | null
  standby: boolean
  warning: string | null
}

/** Estado de un vencimiento (función pura). */
export function renewalStatus(a: { end: string; nextPaidOn: string | null; today: string; gone: boolean; promise?: string | null }): { status: RenewalStatus; gapDays: number | null } {
  if (a.nextPaidOn) {
    const gap = diffDaysYmd(a.nextPaidOn, a.end)
    return { status: gap <= 0 ? "early" : gap <= GRACE_DAYS ? "on_time" : "late", gapDays: gap }
  }
  // Dijo que renueva después y todavía no llega ese día: sigue abierto aunque hayan pasado 30 días o esté en stand-by
  if (a.promise && a.promise >= a.today) return { status: a.end >= a.today ? "upcoming" : "overdue", gapDays: null }
  if (a.end >= a.today) return { status: a.gone ? "lost" : "upcoming", gapDays: null }
  return { status: a.gone || diffDaysYmd(a.today, a.end) > LOST_DAYS ? "lost" : "overdue", gapDays: null }
}

const RENEWED: RenewalStatus[] = ["early", "on_time", "late"]
const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2) }

/** Indicadores de un grupo de vencimientos (función pura; la usa la pantalla con los filtros aplicados). */
export function renewalSummary(list: RenewalCycle[]) {
  const renewed = list.filter((c) => RENEWED.includes(c.status))
  const lost = list.filter((c) => c.status === "lost")
  const pending = list.filter((c) => c.status === "upcoming" || c.status === "overdue")
  const closed = renewed.length + lost.length
  // Para promedios se ignoran fechas dudosas (renovó más de 2 meses antes)
  const gaps = renewed.map((c) => c.gapDays!).filter((g) => g >= -60)
  const sum = (xs: RenewalCycle[], f: (c: RenewalCycle) => number) => Math.round(xs.reduce((s, c) => s + f(c), 0))
  return {
    count: list.length,
    expectedPen: sum(list, (c) => c.amountPen),
    renewed: renewed.length,
    renewedPen: sum(renewed, (c) => c.next?.amountPen ?? 0),
    lost: lost.length,
    lostPen: sum(lost, (c) => c.amountPen),
    pending: pending.length,
    pendingPen: sum(pending, (c) => c.amountPen),
    overdue: list.filter((c) => c.status === "overdue").length,
    /** % que renueva de los vencimientos ya resueltos (renovó o se perdió) */
    rate: closed ? Math.round((renewed.length / closed) * 100) : null,
    onTimeRate: renewed.length ? Math.round((renewed.filter((c) => c.status !== "late").length / renewed.length) * 100) : null,
    medianGap: median(gaps),
    avgDaysWithout: gaps.length ? Math.round((gaps.reduce((s, g) => s + Math.max(0, g), 0) / gaps.length) * 10) / 10 : null,
    buckets: [
      { label: "Antes de vencer", n: gaps.filter((g) => g <= 0).length },
      { label: "1 a 3 días", n: gaps.filter((g) => g >= 1 && g <= 3).length },
      { label: "4 a 7 días", n: gaps.filter((g) => g >= 4 && g <= 7).length },
      { label: "8 a 15 días", n: gaps.filter((g) => g >= 8 && g <= 15).length },
      { label: "16 a 30 días", n: gaps.filter((g) => g >= 16 && g <= 30).length },
      { label: "Más de 30 días", n: gaps.filter((g) => g > 30).length },
    ],
    upgrades: renewed.filter((c) => c.next?.change === "up").length,
    downgrades: renewed.filter((c) => c.next?.change === "down").length,
  }
}
export type RenewalSummary = ReturnType<typeof renewalSummary>

export const NO_RENEW_REASONS = ["Precio", "Horario", "Viaje", "Salud o lesión", "Se mudó", "No le gustó", "Eligió otro lugar", "No responde", "Otro"]
/** De cada 100 que dicen "renuevo después", cuántos se cuentan mientras no haya suficientes promesas para medirlo. */
export const PROMISE_RATE = 80

/**
 * Probabilidad de renovar según los días que lleva vencido, medida con lo que ya pasó (vencimientos de hace 30 a 120 días).
 * Mientras más días pasan sin renovar, menos renuevan: no es lo mismo uno que vence mañana que uno vencido hace dos semanas.
 */
export function renewalOdds(cycles: RenewalCycle[], today: string) {
  const ago = (c: RenewalCycle) => diffDaysYmd(today, c.end)
  const settled = cycles.filter((c) => ago(c) >= 30 && ago(c) < 120)
  const lost = settled.filter((c) => c.status === "lost").length
  const at = (days: number) => {
    const late = settled.filter((c) => c.gapDays !== null && c.gapDays > days).length
    return late + lost >= 10 ? Math.round((late / (late + lost)) * 100) : null
  }
  const upcoming = at(-9999) ?? 60, week1 = Math.min(upcoming, at(3) ?? 45), week2 = Math.min(week1, at(7) ?? 35), later = Math.min(week2, at(14) ?? 25)
  return { upcoming, week1, week2, later }
}
export type RenewalOdds = ReturnType<typeof renewalOdds>
export const oddsFor = (o: RenewalOdds, daysSinceEnd: number) => (daysSinceEnd <= 0 ? o.upcoming : daysSinceEnd <= 7 ? o.week1 : daysSinceEnd <= 14 ? o.week2 : o.later)

/** % con el que se cuenta un plan por vencer: lo prometido, o la probabilidad según sus días. 0 si ya se dio por perdido. */
export function chance(c: RenewalCycle, odds: RenewalOdds, today: string) {
  if (c.status !== "upcoming" && c.status !== "overdue") return 0
  return c.promise && c.promise >= today ? PROMISE_RATE : oddsFor(odds, c.daysSinceEnd)
}

/** Primer mes con todos sus vencimientos registrados: antes no se compara. */
export const FIRST_FULL_MONTH = "2026-09"
export const shiftMonth = (ym: string, n: number) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1)).toISOString().slice(0, 7)

/**
 * Avance de un mes: de todos los planes que vencen en él, qué % ya renovó. `byDay` = cuánto llevaba ese mes en el mismo día
 * de hoy (para comparar el mes en curso con los anteriores); `likely` = cierre probable según `renewalOdds()`.
 */
export function renewalProgress(cycles: RenewalCycle[], odds: RenewalOdds, today: string, month: string) {
  const list = cycles.filter((c) => c.end.startsWith(month) && (c.amountPen > 0 || c.next))
  const s = renewalSummary(list)
  const of = (n: number) => (s.count ? Math.round((n / s.count) * 100) : 0)
  const cut = `${month}-${today.slice(8, 10)}`
  return {
    month, count: s.count, renewed: s.renewed, pending: s.pending, lost: s.lost, overdue: s.overdue, pendingPen: s.pendingPen, lostPen: s.lostPen,
    pct: of(s.renewed), best: of(s.renewed + s.pending),
    byDay: of(list.filter((c) => c.next && c.next.paidOn <= cut).length),
    likely: of(s.renewed + list.reduce((t, c) => t + chance(c, odds, today) / 100, 0)),
  }
}

export const TALK_DAYS = 10
/** Si lo está pensando, o ya se le escribió, se vuelve a preguntar a los 3 días. */
export const TALK_AGAIN_DAYS = 3
/** En planes muy cortos no hay conversación de mitad de plan. */
export const MID_MIN_DAYS = 20

/**
 * Con quién conversar hoy, antes de que venza: TEN = le quedan 10 días o menos y no se sabe si continúa;
 * FIX = a mitad del plan dijo algo que falta corregir; MID = pasó la mitad y nadie le ha preguntado cómo le va.
 */
export function renewalTalks(cycles: RenewalCycle[], today: string) {
  const out: { c: RenewalCycle; step: "TEN" | "FIX" | "MID" }[] = []
  for (const c of cycles) {
    if (c.status !== "upcoming" || c.promise || c.skipped || c.standby || c.amountPen <= 0 || c.start > today) continue
    const left = diffDaysYmd(c.end, today), length = diffDaysYmd(c.end, c.start)
    if (left <= TALK_DAYS) {
      const last = [c.thinkingOn, c.lastContact].filter((d): d is string => !!d).sort().at(-1)
      if (!last || diffDaysYmd(today, last) >= TALK_AGAIN_DAYS) out.push({ c, step: "TEN" })
    } else if (c.mid) {
      if (!c.mid.ok) out.push({ c, step: "FIX" })
    } else if (length >= MID_MIN_DAYS && left * 2 <= length) out.push({ c, step: "MID" })
  }
  return out
}

export type MonthGroup = "open" | "later" | "no" | "renewed"
/** En qué grupo va: ya renovó, dijo que renueva después, no renueva, o falta saber. */
export const monthGroup = (c: RenewalCycle, today: string): MonthGroup =>
  RENEWED.includes(c.status) ? "renewed" : c.status === "lost" ? "no" : c.promise && c.promise >= today ? "later" : "open"

/**
 * Renovaciones de un mes: los planes que vencen en él y, además, los que prometieron pagar en él. En el mes actual también
 * los vencidos de antes que siguen abiertos. Quien promete pagar otro mes se ve aquí, pero su dinero cuenta en ese otro mes.
 */
export function monthRenewals(cycles: RenewalCycle[], odds: RenewalOdds, today: string, month: string) {
  const current = today.slice(0, 7)
  const rows = cycles.filter((c) => c.amountPen > 0 || c.next).filter((c) => {
    if (c.end.startsWith(month)) return true
    const g = monthGroup(c, today)
    return (g === "later" && c.promise!.startsWith(month)) || (month === current && g === "open" && c.end < month)
  }).map((c) => {
    const group = monthGroup(c, today)
    const elsewhere = group === "later" && !c.promise!.startsWith(month)
    const pct = group === "renewed" ? 100 : elsewhere ? 0 : chance(c, odds, today)
    const amount = group === "renewed" ? c.next!.amountPen : c.amountPen
    return { ...c, group, elsewhere, pct, value: amount, expected: (amount * pct) / 100 }
  })
  const sum = (g: MonthGroup, f: (r: (typeof rows)[number]) => number) => Math.round(rows.filter((r) => r.group === g && !r.elsewhere).reduce((s, r) => s + f(r), 0))
  const count = (g: MonthGroup) => rows.filter((r) => r.group === g).length
  const groups = (["renewed", "later", "open", "no"] as const).map((g) => ({ group: g, n: count(g), total: sum(g, (r) => r.value), expected: sum(g, (r) => r.expected) }))
  return { rows, groups, expected: groups.reduce((s, g) => s + g.expected, 0), best: groups.filter((g) => g.group !== "no").reduce((s, g) => s + g.total, 0) }
}
export type MonthRow = ReturnType<typeof monthRenewals>["rows"][number]
