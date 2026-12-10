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
  standby: boolean
  warning: string | null
}

/** Estado de un vencimiento (función pura). */
export function renewalStatus(a: { end: string; nextPaidOn: string | null; today: string; gone: boolean }): { status: RenewalStatus; gapDays: number | null } {
  if (a.nextPaidOn) {
    const gap = diffDaysYmd(a.nextPaidOn, a.end)
    return { status: gap <= 0 ? "early" : gap <= GRACE_DAYS ? "on_time" : "late", gapDays: gap }
  }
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
