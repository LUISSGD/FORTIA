// Objetivos de ventas (funciones puras, sin base de datos): cuánto hay que vender cada mes para cubrir las obligaciones.
//
// Idea: lo que hay que pagar − lo que de verdad va a entrar (renovaciones a la tasa REAL, no al 100 %, + otros ingresos)
// = lo que falta vender a clientes nuevos. De ahí salen los alumnos nuevos y las clases de prueba que hacen falta.

export type SalesGoals = {
  /** % de clases de prueba asistidas que se venden (meta del equipo) */
  conversion: number
  /** % de alumnos que renuevan (meta del equipo) */
  retention: number
  /** Colchón sobre las obligaciones: IGV de lo que se venda de más, comisiones e imprevistos (%) */
  margin: number
  /** En cuántos meses se quiere pagar lo atrasado */
  catchUpMonths: number
}
export const DEFAULT_GOALS: SalesGoals = { conversion: 40, retention: 75, margin: 10, catchUpMonths: 6 }
export const GOAL_LIMITS: Record<keyof SalesGoals, [number, number]> = { conversion: [5, 100], retention: [10, 100], margin: [0, 50], catchUpMonths: [1, 24] }

/** Plan por vencer: lo que pagaría al renovar, cuándo y cada cuántos días vuelve a vencer. */
export type OpenPlan = { amount: number; end: string; days: number; /** Probabilidad de esta renovación (0 a 1); las siguientes usan la tasa general */ first?: number; /** Tipo de plan (Fortia X, Prime, Elite) */ line?: string }
/** Cómo compran los clientes nuevos: qué parte del dinero es de planes de tantos días. */
export type PlanMix = { share: number; days: number }[]

export const addMonths = (ym: string, n: number) => {
  const [y, m] = ym.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7)
}
const addDays = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Desde esta fecha de diciembre ya no se cuenta con alumnos nuevos (feriados): el mes se cierra solo cobrando. */
const HOLIDAYS_FROM = "12-20"
export const isHolidayClose = (today: string) => today.slice(5) >= HOLIDAYS_FROM
/** Mes en el que se trabaja la meta de venta: en el cierre de diciembre, enero. */
export const focusMonth = (today: string) => (isHolidayClose(today) ? addMonths(today.slice(0, 7), 1) : today.slice(0, 7))

/** Suma a `into` lo que se espera cobrar de un plan que se va renovando con probabilidad `rate` cada vez que vence. */
function roll(into: Map<string, number>, plan: OpenPlan, rate: number, firstMonth: string, lastMonth: string) {
  let end = plan.end, weight = plan.first ?? rate
  while (end.slice(0, 7) <= lastMonth && weight > 0.01) {
    const m = end.slice(0, 7) < firstMonth ? firstMonth : end.slice(0, 7)
    into.set(m, (into.get(m) ?? 0) + plan.amount * weight)
    end = addDays(end, Math.max(28, plan.days))
    weight *= rate
  }
}

/** IGV (18 %) incluido en el precio */
export const VAT_IN_PRICE = 18 / 118

/** Con menos conceptos que esto, el mes no tiene todas sus obligaciones cargadas. */
export const MIN_CONCEPTS = 15

/**
 * Completa los meses futuros sin obligaciones cargadas con las de tres meses antes (así entran los arbitrios, que son trimestrales).
 * Lo que ya esté cargado en ese mes se respeta. Devuelve solo las filas estimadas; no se guarda nada.
 */
export function estimateBills<T extends { concept: string; ym: string }>(rows: T[], months: string[]): T[] {
  const added: T[] = []
  for (const m of months) {
    const own = rows.filter((r) => r.ym === m)
    if (own.length >= MIN_CONCEPTS) continue
    const from = addMonths(m, -3), names = new Set(own.map((r) => r.concept))
    added.push(...[...rows, ...added].filter((r) => r.ym === from && !names.has(r.concept)).map((r) => ({ ...r, ym: m })))
  }
  return added
}

/** Lo que se espera cobrar por mes si los planes vigentes se renuevan a la tasa `rate` */
export function renewalsByMonth(i: Pick<ProjectionInput, "months" | "realRate">, plans: OpenPlan[], rate: number) {
  const into = new Map<string, number>()
  for (const p of plans) roll(into, { ...p, first: p.first === undefined || rate >= 1 ? rate : Math.min(0.95, (p.first * rate) / i.realRate) }, rate, i.months[0], i.months.at(-1)!)
  return into
}

export type ProjectionInput = {
  today: string
  /** Del mes actual hacia adelante */
  months: string[]
  obligations: Record<string, number>
  plans: OpenPlan[]
  mix: PlanMix
  /** Otros ingresos de un mes normal (pases de día, productos, nutrición) */
  otherAvg: number
  /** Lo que ya entró este mes */
  received: { newSales: number; renewals: number; other: number }
  /** Venta nueva de un mes normal (al ritmo actual) */
  pace: number
  /** Ingreso total fijo desde el próximo mes. Si se da, la venta nueva es lo que falte para llegar a ese monto (reemplaza a `pace`) */
  income?: number
  ticket: number
  /** Tasa real de renovación (0 a 1): con ella se midieron las probabilidades de cada plan */
  realRate: number
  arrears: number
  /** Todo lo que falta pagar hoy (atrasado + este mes) y lo que hay en la cuenta (null = sin dato) */
  owedNow: number
  cash: number | null
  /** Saldos de planes ya vendidos que se cobran este mes */
  balances?: number
  /** Asistencia a las clases de prueba agendadas (0 a 1) */
  showUp: number
  goals: SalesGoals
  /** Ingreso total de un mes normal: a ese nivel corresponde el IGV ya cargado en las obligaciones */
  usualIncome: number
}

export type MonthTarget = {
  month: string
  obligations: number
  /** Obligaciones + colchón */
  needed: number
  renewals: number
  other: number
  /** Meta de venta nueva del mes para no generar deuda */
  newSales: number
  /** Alumnos nuevos; un ex alumno que vuelve también cuenta como nuevo (decisión de Luis) */
  newClients: number
  /** Clases de prueba asistidas y agendadas (contando a los que faltan) */
  trials: number
  trialsToBook: number
  /** Extra al mes para ponerse al día con lo atrasado */
  catchUp: number
  /** Alumnos nuevos si además se paga la parte de lo atrasado */
  totalClients: number
  /** Deuda al cerrar el mes si se cumple la meta con lo atrasado incluido */
  goalDebt: number
  /** Si las ventas siguen como hasta ahora */
  paceIncome: number
  /** Venta nueva del mes en esa proyección */
  paceSales: number
  /** IGV de lo cobrado el mes anterior por encima de un mes normal (no está en las obligaciones cargadas) */
  extraVat: number
  paceResult: number
  paceDebt: number
}

/** `rate`: % de renovación con el que se proyecta (0 a 1). */
export function projectTargets(i: ProjectionInput, rate: number): MonthTarget[] {
  const [first, last] = [i.months[0], i.months.at(-1)!]
  const base = renewalsByMonth(i, i.plans, rate)
  // La deuda de partida es la misma en todos los escenarios: lo que falta de este mes, a la probabilidad real
  const realNow = new Map<string, number>()
  for (const p of i.plans) roll(realNow, p, i.realRate, first, first)
  // Renovaciones futuras de lo que se venda desde el próximo mes (si se cumple la meta / al ritmo actual)
  const fromGoal = new Map<string, number>(), fromPace = new Map<string, number>()
  const cohort = (into: Map<string, number>, month: string, amount: number) => {
    for (const x of i.mix) roll(into, { amount: amount * x.share, end: addDays(`${month}-15`, x.days), days: x.days }, rate, first, last)
  }
  const [y, m] = first.split("-").map(Number)
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const closing = isHolidayClose(i.today)
  const left = (daysInMonth - Number(i.today.slice(8, 10))) / daysInMonth
  let debt = i.arrears, startDebt = 0, goalDebt = 0, lastIncome = 0

  return i.months.map((month, k) => {
    const now = k === 0
    const obligations = i.obligations[month] ?? 0
    const needed = obligations * (1 + i.goals.margin / 100)
    const fixed = (base.get(month) ?? 0) + (now ? i.received.renewals : 0)
    const other = now ? i.received.other + (i.balances ?? 0) + i.otherAvg * left : i.otherAvg
    const renewals = fixed + (fromGoal.get(month) ?? 0)
    const newSales = Math.max(0, needed - renewals - other)
    if (!now) cohort(fromGoal, month, newSales)
    const newClients = Math.ceil(newSales / Math.max(1, i.ticket))
    const trials = Math.ceil(newClients / (i.goals.conversion / 100))

    const before = fixed + (fromPace.get(month) ?? 0) + other
    const fixedIncome = now ? undefined : i.income
    const paceNew = now ? i.received.newSales + (closing ? 0 : i.pace * left) : fixedIncome === undefined ? i.pace : Math.max(0, fixedIncome - before)
    const paceIncome = fixedIncome ?? before + paceNew
    if (!now) cohort(fromPace, month, paceNew)
    const extraVat = now ? 0 : Math.max(0, lastIncome - i.usualIncome) * VAT_IN_PRICE
    const paceResult = paceIncome - obligations - extraVat
    // Este mes se parte de lo que de verdad se debe y hay en la cuenta; después se suma el resultado de cada mes
    const toCome = (realNow.get(month) ?? 0) + other + paceNew - i.received.newSales - i.received.other
    debt = Math.max(0, now && i.cash !== null ? i.owedNow - i.cash - toCome : debt - paceResult)
    if (now) startDebt = goalDebt = debt
    // Lo de este mes, a la probabilidad real; después, lo proyectado
    lastIncome = now ? i.received.renewals + i.received.newSales + i.received.other + toCome : paceIncome
    const r = Math.round
    const catchUp = now || k > i.goals.catchUpMonths ? 0 : startDebt / i.goals.catchUpMonths
    // Si las renovaciones ya cubren el mes, lo que sobra también baja la deuda
    if (!now) goalDebt = Math.max(0, goalDebt - catchUp - Math.max(0, renewals + other - needed))
    const totalClients = Math.ceil((newSales + catchUp) / Math.max(1, i.ticket))
    return {
      month, obligations: r(obligations), needed: r(needed), renewals: r(renewals), other: r(other), newSales: r(newSales), newClients, trials,
      trialsToBook: Math.ceil(trials / Math.max(0.2, i.showUp)), catchUp: r(catchUp), totalClients, goalDebt: r(goalDebt),
      paceIncome: r(paceIncome), paceSales: r(paceNew), extraVat: r(extraVat), paceResult: r(paceResult), paceDebt: r(debt),
    }
  })
}

/** Años que se proyectan para buscar el mes en que se salda la deuda */
export const PAYOFF_YEARS = 3

/**
 * Proyección larga, a PAYOFF_YEARS años: mes en que la deuda llega a cero si las ventas siguen al ritmo de `pace` (null = no ocurre en ese plazo).
 * Los primeros meses son los mismos de projectTargets(); después de los meses cargados, las obligaciones repiten su promedio.
 */
export function projectPayoff(i: ProjectionInput, rate: number): { months: MonthTarget[]; paidIn: string | null } {
  const ahead = i.months.slice(1)
  const usual = ahead.reduce((s, m) => s + (i.obligations[m] ?? 0), 0) / Math.max(1, ahead.length)
  const months = Array.from({ length: PAYOFF_YEARS * 12 + 1 }, (_, k) => addMonths(i.months[0], k))
  const obligations = Object.fromEntries(months.map((m) => [m, i.months.includes(m) ? i.obligations[m] ?? 0 : usual]))
  const t = projectTargets({ ...i, months, obligations }, rate)
  return { months: t, paidIn: t.find((x) => x.paceDebt === 0)?.month ?? null }
}
