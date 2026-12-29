import { addDaysYmd, diffDaysYmd } from "./dates"

// Captación de clases de prueba: después de la clase hay `CAPTURE_DAYS` días de calendario para que la persona se inscriba (función pura).
// Se cuenta desde el día de la clase hasta el primer pago de su plan, no hasta el día en que alguien lo marcó en la app.

export const CAPTURE_DAYS = 3
export const captureDeadline = (trialDate: string) => addDaysYmd(trialDate, CAPTURE_DAYS)

export type CaptureInput = { name: string; date: string; trainer: string | null; won: boolean; lost: boolean; /** Primer pago del plan, si ya pagó */ paidOn: string | null }
/** ON_TIME: pagó en plazo · LATE: se inscribió después (o sin pago registrado) · LOST: no se inscribió · OPEN: todavía en plazo · OVERDUE: venció y nadie dijo si se inscribió */
export type CaptureState = "ON_TIME" | "LATE" | "LOST" | "OPEN" | "OVERDUE"

export function captureState(t: CaptureInput, today: string): CaptureState {
  if (t.paidOn) return t.paidOn <= captureDeadline(t.date) ? "ON_TIME" : "LATE"
  if (t.lost) return "LOST"
  if (today <= captureDeadline(t.date)) return "OPEN"
  return t.won ? "LATE" : "OVERDUE"
}

const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : null)

/** Indicadores de un grupo de clases dadas. La tasa en plazo no cuenta las que todavía están dentro de los días. */
export function captureStats(list: CaptureInput[], today: string) {
  const states = list.map((t) => captureState(t, today))
  const n = (s: CaptureState) => states.filter((x) => x === s).length
  const paid = list.filter((t) => t.paidOn).map((t) => Math.max(0, diffDaysYmd(t.paidOn!, t.date)))
  const won = n("ON_TIME") + n("LATE") + list.filter((t, k) => states[k] === "OPEN" && t.won).length
  const decided = list.length - n("OPEN")
  return {
    attended: list.length, decided, onTime: n("ON_TIME"), won, lost: n("LOST"), open: n("OPEN"), overdue: n("OVERDUE"),
    rate: pct(n("ON_TIME"), decided), total: pct(won, list.length),
    avgDays: paid.length ? Math.round((paid.reduce((a, b) => a + b, 0) / paid.length) * 10) / 10 : null,
  }
}

/** Lo que falta para que venza el plazo, en palabras. */
export function captureLabel(trialDate: string, today: string) {
  const left = diffDaysYmd(captureDeadline(trialDate), today)
  return left > 1 ? `Quedan ${left} días para inscribirlo` : left === 1 ? "Queda 1 día para inscribirlo" : left === 0 ? "Último día para inscribirlo" : `Plazo vencido hace ${-left} ${left === -1 ? "día" : "días"}`
}
