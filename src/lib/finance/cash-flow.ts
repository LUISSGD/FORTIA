// Flujo de caja del Panel del negocio (función pura): los mismos números de projectTargets(), separados por concepto,
// y el calendario para pagar lo pendiente. Cada mes se pagan primero sus obligaciones; lo que sobra baja los saldos, en orden de prioridad.
import { projectTargets, renewalsByMonth, type ProjectionInput } from "./sales-rules"

export type Bill = { concept: string; group: string; /** Monto en soles por mes ("YYYY-MM") */ byMonth: Record<string, number> }
export type OwedBill = { concept: string; month: string; pen: number }
export type CashFlowInput = {
  projection: ProjectionInput
  bills: Bill[]
  /** Meses sin obligaciones cargadas: sus montos son estimados */
  estimated: string[]
  /** Pendiente de este mes y de los anteriores, ya en orden de pago */
  owed: OwedBill[]
  /** Reparto de la venta nueva por tipo de plan y de los otros ingresos por categoría (suman 1) */
  salesShare: Share[]
  otherShare: Share[]
}
export type Share = { label: string; share: number }
export type FlowRow = { label: string; cells: number[] }
export type FlowGroup = FlowRow & { rows: FlowRow[] }
export type CashFlow = {
  months: string[]
  opening: number[]
  income: FlowGroup[]; incomeTotal: number[]
  bills: FlowGroup[]; billsTotal: number[]
  result: number[]
  paid: FlowGroup
  closing: number[]
  /** Saldos pendientes al cierre y deuda neta (saldos − caja) */
  pending: number[]
  netDebt: number[]
}

// Orden de pago propuesto: equipo, tributos, servicios, alquiler, detracciones, edificio y el resto
const PRIORITY = [/sueldo|comisi|evalu/i, /igv|pdt|essalud|afp|renta/i, /luz|internet|agua/i, /alquiler/i, /detracci/i, /mantenimiento|arbitrio/i]
export const payRank = (concept: string) => { const k = PRIORITY.findIndex((r) => r.test(concept)); return k < 0 ? PRIORITY.length : k }

const add = (rows: { cells: number[] }[], n: number) => Array.from({ length: n }, (_, k) => rows.reduce((s, r) => s + r.cells[k], 0))
const group = (label: string, rows: FlowRow[], n: number): FlowGroup => {
  const used = rows.filter((r) => r.cells.some((v) => Math.abs(v) >= 0.5))
  return { label, rows: used, cells: add(used, n) }
}

/** `rate`: renovación (0 a 1). `pace`: venta nueva al mes desde el próximo mes. El primer mes es solo lo que falta cobrar y pagar. */
export function buildCashFlow(input: CashFlowInput, rate: number, pace: number): CashFlow {
  const P = { ...input.projection, pace }
  const { months, received } = P
  const n = months.length
  const t = projectTargets(P, rate)
  const kinds = [...new Set(P.plans.map((p) => p.line ?? "Otros planes"))].sort()

  // ── Ingresos
  const current = kinds.map((label) => {
    const plans = P.plans.filter((p) => (p.line ?? "Otros planes") === label)
    // Lo que falta de este mes va a la probabilidad real, igual que la deuda de cierre
    const real = renewalsByMonth(P, plans, P.realRate), next = renewalsByMonth(P, plans, rate)
    return { label, cells: months.map((m, k) => (k ? next : real).get(m) ?? 0) }
  })
  const all = renewalsByMonth(P, P.plans, rate)
  const sales = months.map((_, k) => (k ? pace : Math.max(0, t[0].paceIncome - (all.get(months[0]) ?? 0) - received.renewals - received.newSales - t[0].other)))
  const again = months.map((m, k) => (k ? Math.max(0, t[k].paceIncome - (all.get(m) ?? 0) - t[k].other - pace) : 0))
  const other = months.map((_, k) => (k ? P.otherAvg : Math.max(0, t[0].other - received.other - (P.balances ?? 0))))
  const income = [
    group("Renovaciones de alumnos actuales", current, n),
    group("Altas nuevas", input.salesShare.map((s) => ({ label: s.label, cells: sales.map((v) => v * s.share) })), n),
    group("Renovaciones de las altas nuevas", [{ label: "Todos los planes", cells: again }], n),
    group("Otros ingresos", [...input.otherShare.map((s) => ({ label: s.label, cells: other.map((v) => v * s.share) })), { label: "Saldos de planes ya vendidos", cells: months.map((_, k) => (k ? 0 : P.balances ?? 0)) }], n),
  ].filter((g) => g.rows.length)
  const incomeTotal = add(income, n)

  // ── Obligaciones de cada mes (las del mes actual están en los saldos pendientes)
  const names = [...new Set(input.bills.map((b) => b.group))]
  const bills = names.map((g) => group(g, input.bills.filter((b) => b.group === g).map((b) => ({ label: b.concept, cells: months.map((m, k) => (k ? b.byMonth[m] ?? 0 : 0)) })), n)).filter((g) => g.rows.length)
  bills.push(group("IGV adicional", [{ label: "Por cobrar más que en un mes promedio", cells: t.map((x) => x.extraVat) }], n))
  const billsTotal = add(bills, n)
  const result = incomeTotal.map((v, k) => v - billsTotal[k])

  // ── Pago de saldos pendientes, hasta donde alcanza la caja
  const left = input.owed.map((o) => o.pen)
  const paidBy = new Map<string, number[]>(input.owed.map((o) => [o.concept, months.map(() => 0)]))
  const opening: number[] = [], closing: number[] = [], pending: number[] = []
  let cash = P.cash ?? 0
  for (let k = 0; k < n; k++) {
    opening.push(cash)
    cash += result[k]
    input.owed.forEach((o, i) => {
      const pay = Math.min(left[i], Math.max(0, cash))
      left[i] -= pay
      cash -= pay
      paidBy.get(o.concept)![k] += pay
    })
    closing.push(cash)
    pending.push(left.reduce((a, b) => a + b, 0))
  }
  return {
    months, opening, income, incomeTotal, bills, billsTotal, result,
    paid: group("Pago de saldos pendientes", [...paidBy].map(([label, cells]) => ({ label, cells })), n),
    closing, pending, netDebt: pending.map((v, k) => Math.max(0, v - closing[k])),
  }
}
