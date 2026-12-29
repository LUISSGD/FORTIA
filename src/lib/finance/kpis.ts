// Panel de KPIs (función pura): los indicadores de Objetivos de ventas, cada uno con su meta y su estado.
import { CAPTURE_DAYS } from "@/lib/coaching/trial-capture"
import type { SalesBoardData } from "./sales-goals"

/** Alumnos nuevos al mes para no perder dinero si se cumple la meta de renovación (el mismo dato del informe al directorio) */
export const JOINS_GOAL = 12
/** Asistencia a las clases de prueba agendadas y días de gastos que debería cubrir la caja: referencias, no salen de los datos */
export const SHOW_UP_GOAL = 70
export const CASH_DAYS_GOAL = 30

export type KpiState = "ok" | "near" | "low" | "none"
export type KpiUnit = "soles" | "pct" | "count" | "days"
export type Kpi = {
  key: string; title: string; unit: KpiUnit
  value: number | null
  /** Meta en palabras */
  goal: string
  state: KpiState
  /** De dónde sale el número */
  hint: string
  href: string
  /** Muestra "+" en los positivos */
  signed?: boolean
  trend?: { month: string; value: number }[]
}
export type KpiGroup = { title: string; items: Kpi[] }

const S = (n: number) => `${Math.round(n) < 0 ? "−" : ""}S/ ${Math.abs(Math.round(n)).toLocaleString("en-US")}`
const NAMES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre"]
export const monthName = (ym: string) => NAMES[Number(ym.slice(5, 7)) - 1]

/** Porcentajes y niveles: cumple, está cerca (85 % de la meta o más) o está por debajo. */
export const level = (value: number | null, goal: number): KpiState => (value === null ? "none" : value >= goal ? "ok" : value >= goal * 0.85 ? "near" : "low")
/** Lo que se acumula en el mes: antes de fin de mes se compara con lo que debería llevar a la fecha. */
export const pace = (value: number, goal: number, elapsed: number): KpiState => (value >= goal ? "ok" : value >= goal * elapsed ? "near" : "low")

export function buildKpis(d: SalesBoardData): KpiGroup[] {
  const cur = d.history.at(-1)!, { goals, projection: p, capture: c, base } = d
  const day = Number(d.today.slice(8, 10)), last = new Date(Date.UTC(Number(d.month.slice(0, 4)), Number(d.month.slice(5, 7)), 0)).getUTCDate()
  const elapsed = day / last, m = monthName(d.month)
  const trend = (f: (h: (typeof d.history)[number]) => number | null) => d.history.flatMap((h) => { const v = f(h); return v === null ? [] : [{ month: h.month, value: v }] })
  const bills = p.obligations[d.month] ?? 0
  // Un ex alumno que vuelve cuenta como alumno nuevo
  const joins = (h: typeof cur) => h.newClients + h.backClients
  const net = p.owedNow - (d.cash?.pen ?? 0)
  const cashDays = d.cash && bills ? Math.max(0, Math.round((d.cash.pen / bills) * 30)) : null
  const trialsGoal = Math.ceil(JOINS_GOAL / (goals.conversion / 100))
  const { attended, noShow } = d.trials.recent
  const showUp = attended + noShow ? Math.round((attended / (attended + noShow)) * 100) : null
  // Lo que tienen que pagar los alumnos cada mes para cubrir las obligaciones con el margen (igual que en Objetivos de ventas)
  const fromPlans = Math.max(0, (p.obligations[d.focus] ?? bills) * (1 + goals.margin / 100) - p.otherAvg)
  const breakEven = Math.ceil(fromPlans / Math.max(1, base.perClient)), perClientGoal = base.clients ? Math.ceil(fromPlans / base.clients) : 0

  return [
    { title: "Dinero", items: [
      { key: "ingresos", title: `Ingresos de ${m}`, unit: "soles", value: cur.income, goal: `${S(bills)}, las obligaciones del mes`, state: pace(cur.income, bills, elapsed), hint: cur.income >= bills ? "Cubre las obligaciones del mes" : `Faltan ${S(bills - cur.income)} para cubrir el mes`, href: "/finances/panel", trend: trend((h) => h.income) },
      { key: "deuda", title: "Deuda neta", unit: "soles", value: net, goal: "S/ 0", state: net <= 0 ? "ok" : "low", hint: d.cash ? `${S(p.owedNow)} por pagar menos ${S(d.cash.pen)} en caja` : `${S(p.owedNow)} por pagar. Falta registrar la caja`, href: "/finances/panel" },
      { key: "caja", title: "Días que cubre la caja", unit: "days", value: cashDays, goal: `${CASH_DAYS_GOAL} días`, state: level(cashDays, CASH_DAYS_GOAL), hint: d.cash ? `${S(d.cash.pen)} al ${d.cash.date.slice(8)}/${d.cash.date.slice(5, 7)}, sin contar lo atrasado` : "Falta registrar la caja en Plan del mes", href: "/finances/plan" },
    ] },
    { title: "Captación", items: [
      { key: "nuevos", title: `Alumnos nuevos en ${m}`, unit: "count", value: joins(cur), goal: `${JOINS_GOAL} al mes`, state: pace(joins(cur), JOINS_GOAL, elapsed), hint: `${cur.newClients} por primera vez y ${cur.backClients} que ${cur.backClients === 1 ? "volvió" : "volvieron"}`, href: "/ventas", trend: trend(joins) },
      { key: "pruebas", title: `Clases de prueba dadas en ${m}`, unit: "count", value: cur.trials.attended, goal: `${trialsGoal} al mes`, state: pace(cur.trials.attended, trialsGoal, elapsed), hint: `Para ${JOINS_GOAL} alumnos nuevos si se inscriben ${goals.conversion} de cada 100`, href: "/ventas#captacion" },
      { key: "asistencia", title: "Asisten a su clase de prueba", unit: "pct", value: showUp, goal: `${SHOW_UP_GOAL} %`, state: level(showUp, SHOW_UP_GOAL), hint: `${attended} de ${attended + noShow} en 90 días`, href: "/ventas#captacion" },
      { key: "captacion", title: `Se inscriben en ${CAPTURE_DAYS} días`, unit: "pct", value: c.rate, goal: `${goals.conversion} %`, state: level(c.rate, goals.conversion), hint: `${c.onTime} de ${c.decided} clases en 90 días. En total: ${c.total ?? 0} %`, href: "/ventas#captacion" },
    ] },
    { title: "Retención", items: [
      { key: "renovacion", title: "Tasa de renovación", unit: "pct", value: d.settledCount ? d.realRate : null, goal: `${goals.retention} %`, state: level(d.settledCount ? d.realRate : null, goals.retention), hint: `${d.settledCount} planes que vencieron hace 1 a 4 meses`, href: "/finances/renovaciones", trend: trend((h) => (h.current ? null : h.rate)) },
      { key: "porcobrar", title: `Vencimientos de ${m} sin cobrar`, unit: "count", value: cur.pending, goal: "0 al cierre", state: cur.pending === 0 ? "ok" : "near", hint: cur.pending ? `${S(cur.pendingPen)} en ${cur.pending === 1 ? "un plan" : "planes"} por renovar` : "Todos resueltos", href: "/finances/renovaciones" },
      { key: "balance", title: `Balance de alumnos en ${m}`, unit: "count", signed: true, value: joins(cur) - cur.lost, goal: "Más de 0", state: joins(cur) - cur.lost - cur.pending > 0 ? "ok" : joins(cur) >= cur.lost ? "near" : "low", hint: `${joins(cur)} entraron y ${cur.lost} no renovaron${cur.pending ? `. Falta definir: ${cur.pending}` : ""}`, href: "/finances/panel", trend: trend((h) => joins(h) - h.lost) },
    ] },
    { title: "Alumnos", items: [
      { key: "alumnos", title: "Alumnos que pagan", unit: "count", value: base.clients, goal: String(breakEven), state: level(base.clients, breakEven), hint: `Con ${breakEven} pagando lo de hoy, FORTIA cubre sus gastos y un margen de ${goals.margin} %`, href: "/ventas" },
      { key: "poralumno", title: "Ingreso mensual por alumno", unit: "soles", value: base.clients ? base.perClient : null, goal: S(perClientGoal), state: level(base.clients ? base.perClient : null, perClientGoal), hint: `Con los ${base.clients} alumnos de hoy, harían falta ${S(perClientGoal)}`, href: "/ventas" },
    ] },
  ]
}
