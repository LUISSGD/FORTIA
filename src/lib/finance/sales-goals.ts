import { prisma } from "@/lib/prisma"
import { calendarYmd } from "@/lib/calendar"
import { normalizePhone } from "@/lib/phone"
import { addDaysYmd, diffDaysYmd, todayYmd } from "@/lib/coaching/dates"
import { getSamePerson, getSetting } from "@/lib/app-settings"
import { matchTrialClient } from "@/lib/coaching/trials"
import { captureDeadline, captureState, captureStats, type CaptureInput } from "@/lib/coaching/trial-capture"
import { getRenewalCycles, realRenewalRate } from "./renewal-cycles"
import { getRenewalProjection } from "./renewals"
import { chance, renewalOdds, renewalSummary } from "./renewal-rules"
import { addMonths, DEFAULT_GOALS, estimateBills, focusMonth, GOAL_LIMITS, MIN_CONCEPTS, type OpenPlan, type PlanMix, type SalesGoals } from "./sales-rules"

// Datos de "Objetivos de ventas": obligaciones, ingresos nuevos y de renovación, alumnos que no renovaron y clases de prueba.
// No devuelve el detalle de las obligaciones (hay sueldos): el equipo de ventas solo ve el total del mes.

export const SALES_GOALS_KEY = "sales_goals"
/** Primer mes con pagos completos en la app. */
const FIRST_MONTH = "2026-08"
const OTHER_LABELS: Record<string, string> = { DAY_PASS: "Pases de día", NUTRITION: "Nutrición", PRODUCT_SALE: "Productos" }
/** Meses que se proyectan, contando el actual. */
const HORIZON = 7

export function parseGoals(raw: unknown): SalesGoals {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const out = { ...DEFAULT_GOALS }
  for (const k of Object.keys(GOAL_LIMITS) as (keyof SalesGoals)[]) {
    const n = Number(src[k])
    if (src[k] != null && Number.isFinite(n)) out[k] = Math.round(Math.min(GOAL_LIMITS[k][1], Math.max(GOAL_LIMITS[k][0], n)))
  }
  return out
}
export async function getSalesGoals(): Promise<SalesGoals> {
  const s = await getSetting(SALES_GOALS_KEY)
  try { return parseGoals(s ? JSON.parse(s.value) : null) } catch { return DEFAULT_GOALS }
}

/** Tipo de plan por su nombre */
export const planLine = (plan: string) => (/elite/i.test(plan) ? "Elite Athlete (personalizado)" : /prime/i.test(plan) ? "Prime Athlete" : /fortia x/i.test(plan) ? "Fortia X" : "Otros planes")
export const shares = (xs: { label: string; pen: number }[]) => {
  const all = xs.reduce((s, x) => s + x.pen, 0), by = new Map<string, number>()
  for (const x of xs) by.set(x.label, (by.get(x.label) ?? 0) + x.pen)
  return [...by].map(([label, v]) => ({ label, share: v / all })).sort((a, b) => b.share - a.share)
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)

export async function getSalesBoard() {
  const today = todayYmd()
  const month = today.slice(0, 7)
  const [{ cycles, rate }, goals, current, balances, allIncomes, clients, trials, expenses, bank] = await Promise.all([
    getRenewalCycles(),
    getSalesGoals(),
    getSamePerson(),
    getRenewalProjection(month).then((p) => p.balancesTotal),
    prisma.income.findMany({ select: { amount: true, currency: true, category: true, date: true, clientId: true } }),
    prisma.client.findMany({ select: { id: true, firstName: true, lastName: true, phone: true, createdAt: true, partnerOfId: true } }),
    prisma.trialClass.findMany({ select: { id: true, firstName: true, lastName: true, phone: true, trialDate: true, status: true, trainer: true, clientId: true, enrolled: true, lostReason: true, lead: { select: { stage: true } } }, orderBy: { trialDate: "asc" } }),
    prisma.monthlyExpense.findMany({ select: { concept: true, amount: true, currency: true, exchangeRate: true, month: true, year: true, status: true } }),
    prisma.cashPlan.findUnique({ where: { yearMonth: month }, select: { bankPen: true, bankUsd: true, exchangeRate: true, bankUpdatedAt: true } }),
  ])
  const incomes = allIncomes.map((i) => ({ ...i, clientId: i.clientId && current(i.clientId) }))
  const pen = (n: number, c: string) => (c === "USD" ? n * rate : n)

  // ── Ingresos: cliente nuevo = los pagos de plan del mes en que pagó por primera vez
  const plan = (c: string) => c === "MEMBERSHIP" || c === "PERSONAL_TRAINING"
  const rows = incomes.map((i) => ({ ...i, ymd: calendarYmd(i.date), pen: pen(i.amount, i.currency) })).filter((i) => i.ymd <= today && i.pen > 0)
  const firstPaid = new Map<string, string>()
  for (const i of rows) if (i.clientId && plan(i.category) && (!firstPaid.has(i.clientId) || i.ymd < firstPaid.get(i.clientId)!)) firstPaid.set(i.clientId, i.ymd)
  const income = (m: string) => {
    const o = { newSales: 0, renewals: 0, other: 0 }
    for (const i of rows) if (i.ymd.startsWith(m)) {
      if (!plan(i.category)) o.other += i.pen
      else if (i.clientId && firstPaid.get(i.clientId)!.startsWith(m)) o.newSales += i.pen
      else o.renewals += i.pen
    }
    return o
  }
  const newClients = (m: string) => [...firstPaid.values()].filter((d) => d.startsWith(m)).length

  // Ex alumnos que volvieron: pagaron después de más de 30 días sin ningún plan. Suman al avance de la meta de alumnos nuevos.
  const cameBack = (m: string) => cycles.filter((c) => c.next?.paidOn.startsWith(m) && c.gapDays! > 30 && !cycles.some((x) => x.clientId === c.clientId && x.paidOn < c.next!.paidOn && diffDaysYmd(c.next!.paidOn, x.end) <= 30))

  // ── Obligaciones por mes (solo totales) y lo atrasado sin pagar
  const oblig = new Map<string, { total: number; pending: number; n: number }>()
  for (const e of expenses) {
    const k = `${e.year}-${String(e.month).padStart(2, "0")}`
    const o = oblig.get(k) ?? { total: 0, pending: 0, n: 0 }
    const v = e.currency === "USD" ? e.amount * (e.exchangeRate ?? rate) : e.amount
    o.total += v
    o.n += v > 1 ? 1 : 0
    if (e.status !== "PAGADO") o.pending += v
    oblig.set(k, o)
  }
  const cash = bank?.bankUpdatedAt ? { pen: Math.round(bank.bankPen + bank.bankUsd * bank.exchangeRate), date: calendarYmd(bank.bankUpdatedAt) } : null
  const arrears = [...oblig].filter(([k]) => k < month).reduce((s, [, o]) => s + o.pending, 0)

  // ── Clases de prueba. Se vendió = marcada "se inscribió", enlazada a un cliente o, si nadie marcó nada, hay una ficha de esos días que coincide
  const files = clients.map((c) => ({ ...c, since: firstPaid.get(c.id) ?? calendarYmd(c.createdAt) }))
  const wonTrial = (t: (typeof trials)[number]) =>
    !!t.clientId || t.enrolled === true || (t.enrolled === null && (t.lead?.stage === "WON" || !!matchTrialClient({ ...t, date: calendarYmd(t.trialDate) }, files)))
  const tr = trials.filter((t) => t.status !== "CANCELLED").map((t) => ({ enrolled: t.enrolled, lost: t.enrolled === false || t.lead?.stage === "LOST", reason: t.lostReason, ymd: calendarYmd(t.trialDate), status: t.status, won: t.status !== "NO_SHOW" && wonTrial(t), name: `${t.firstName} ${t.lastName ?? ""}`.trim(), trainer: t.trainer }))
  const trialStats = (list: typeof tr) => {
    const attended = list.filter((t) => t.status === "ATTENDED").length, noShow = list.filter((t) => t.status === "NO_SHOW").length
    const won = list.filter((t) => t.status === "ATTENDED" && t.won).length
    return {
      booked: list.length, attended, noShow, won,
      unmarked: list.filter((t) => t.status === "SCHEDULED" && t.ymd < today).length,
      upcoming: list.filter((t) => t.status === "SCHEDULED" && t.ymd >= today).length,
      conversion: attended ? Math.round((won / attended) * 100) : null,
    }
  }
  const recent = trialStats(tr.filter((t) => t.ymd >= addDaysYmd(today, -90)))
  const showUp = recent.attended + recent.noShow >= 5 ? recent.attended / (recent.attended + recent.noShow) : 0.7

  // ── Captación: de los que asistieron, quién pagó su plan dentro de los días de plazo
  const paidAfter = (t: (typeof trials)[number]) => {
    const file = t.clientId ?? matchTrialClient({ ...t, date: calendarYmd(t.trialDate) }, files)?.id
    if (!file) return null
    // Un ex alumno puede tener pagos de antes: vale el primero desde la clase (o hasta 3 días antes, si reservó pagando)
    const id = current(file), from = addDaysYmd(calendarYmd(t.trialDate), -3)
    return rows.filter((i) => i.clientId === id && plan(i.category) && i.ymd >= from).map((i) => i.ymd).sort()[0] ?? null
  }
  const given: CaptureInput[] = trials.filter((t) => t.status === "ATTENDED").map((t) => {
    const won = wonTrial(t)
    return { name: `${t.firstName} ${t.lastName ?? ""}`.trim(), date: calendarYmd(t.trialDate), trainer: t.trainer, won, lost: !won && (t.enrolled === false || t.lead?.stage === "LOST"), paidOn: won ? paidAfter(t) : null }
  })
  const given90 = given.filter((t) => t.date >= addDaysYmd(today, -90))
  const capture = {
    ...captureStats(given90, today),
    byTrainer: [...new Set(given90.map((t) => t.trainer ?? "Sin entrenador"))].map((x) => ({ label: x, ...captureStats(given90.filter((t) => (t.trainer ?? "Sin entrenador") === x), today) })).sort((a, b) => b.attended - a.attended),
    byMonth: [...new Set(given90.map((t) => t.date.slice(0, 7)))].sort().reverse().map((x) => ({ label: x, ...captureStats(given90.filter((t) => t.date.startsWith(x)), today) })),
    toClose: given90.filter((t) => !t.won && ["OPEN", "OVERDUE"].includes(captureState(t, today))).map((t) => ({ name: t.name, date: t.date, trainer: t.trainer, overdue: today > captureDeadline(t.date) })).sort((a, b) => Number(a.overdue) - Number(b.overdue) || (a.overdue ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date))),
    unpaid: given90.filter((t) => t.won && !t.paidOn).map((t) => ({ name: t.name, date: t.date })),
  }

  // ── Mes a mes
  const past: string[] = []
  for (let m = FIRST_MONTH; m <= month; m = addMonths(m, 1)) past.push(m)
  const history = past.slice(-6).map((m) => {
    const s = renewalSummary(cycles.filter((c) => c.end.startsWith(m)))
    const i = income(m), o = oblig.get(m)
    const total = i.newSales + i.renewals + i.other
    const back = cameBack(m)
    const complete = !!o && o.n >= MIN_CONCEPTS
    return {
      month: m, current: m === month,
      due: s.count, duePen: s.expectedPen, renewed: s.renewed, renewedPen: s.renewedPen, lost: s.lost, lostPen: s.lostPen, pending: s.pending, pendingPen: s.pendingPen, rate: s.rate,
      newClients: newClients(m), newPen: Math.round(i.newSales), backClients: back.length, backPen: Math.round(Math.min(i.renewals, back.reduce((s, c) => s + c.next!.amountPen, 0))), renewalIncome: Math.round(i.renewals), other: Math.round(i.other), income: Math.round(total),
      obligations: complete ? Math.round(o.total) : null, result: complete ? Math.round(total) - Math.round(o.total) : null,
      trials: trialStats(tr.filter((t) => t.ymd.startsWith(m))),
    }
  })
  const done = history.filter((h) => !h.current)

  // ── Ritmo real: renovación de los vencimientos ya resueltos (hace 30 a 120 días), venta nueva y otros ingresos de 3 meses
  const { rate: realRate, count: settledCount } = realRenewalRate(cycles, today)
  const last3 = done.slice(-3)
  const pace = avg(last3.map((h) => h.newPen))
  const ticketMonths = history.slice(-4)
  const soldClients = ticketMonths.reduce((s, h) => s + h.newClients, 0)
  const ticket = soldClients ? ticketMonths.reduce((s, h) => s + h.newPen, 0) / soldClients : 600

  // ── Planes vigentes (el último de cada alumno) y cómo compran los nuevos
  const days = (c: { start: string; end: string }) => Math.max(28, diffDaysYmd(c.end, c.start))
  const odds = renewalOdds(cycles, today)
  const open = cycles.filter((c) => !c.next && (c.status === "upcoming" || c.status === "overdue") && c.amountPen > 0)
  const plans: OpenPlan[] = open.map((c) => ({ amount: c.amountPen, end: c.promise && c.promise > c.end ? c.promise : c.end, days: days(c), first: chance(c, odds, today) / 100, line: planLine(c.plan) }))
  const monthly = open.reduce((s, c) => s + (c.amountPen / days(c)) * 30, 0)
  const firstCycles = cycles.filter((c) => c.amountPen > 0 && firstPaid.get(c.clientId) === c.paidOn && c.paidOn >= addDaysYmd(today, -120))
  const mixTotal = firstCycles.reduce((s, c) => s + c.amountPen, 0)
  const mix: PlanMix = mixTotal ? [30, 90, 180].map((d) => ({ days: d, share: firstCycles.filter((c) => (days(c) <= 45 ? 30 : days(c) <= 120 ? 90 : 180) === d).reduce((s, c) => s + c.amountPen, 0) / mixTotal })).filter((x) => x.share > 0) : [{ days: 30, share: 1 }]

  const months = Array.from({ length: HORIZON }, (_, k) => addMonths(month, k))
  // Si un mes de la proyección no tiene sus obligaciones cargadas, se estiman: si no, saldría sin gastos
  const bills = expenses.map((e) => ({ concept: e.concept, ym: `${e.year}-${String(e.month).padStart(2, "0")}`, pen: e.currency === "USD" ? e.amount * (e.exchangeRate ?? rate) : e.amount }))
  const estimated = estimateBills(bills, months.slice(1))
  const obligationsOf = (m: string) => (oblig.get(m)?.total ?? 0) + estimated.filter((e) => e.ym === m).reduce((s, e) => s + e.pen, 0)
  const cur = history.at(-1)!
  const from = addDaysYmd(today, -120)
  const openIds = new Set(cycles.filter((c) => c.status === "upcoming").map((c) => c.clientId))
  const lastEnd = new Map(cycles.map((c) => [c.clientId, c.id])) // vienen ordenados por fecha de fin
  // ── A quién recuperar: uno por alumno (su último plan), sin los que ya volvieron
  const lost = cycles
    .filter((c) => !openIds.has(current(c.clientId)) && lastEnd.get(c.clientId) === c.id)
    .filter((c) => (c.status === "lost" || c.status === "overdue") && c.end >= from && c.end <= today && c.amountPen > 0)
    .map((c) => ({ clientId: c.clientId, name: c.name, trainer: c.trainer, plan: c.plan, end: c.end, amount: c.amountPen, overdue: c.status === "overdue", hasPhone: !!normalizePhone(c.phone) }))
    .sort((a, b) => Number(b.overdue) - Number(a.overdue) || b.end.localeCompare(a.end))
  const pool = lost.filter((c) => !c.overdue)
  const focus = focusMonth(today)
  const dueFocus = open.filter((c) => c.end.startsWith(focus))
  return {
    today, month, goals, focus,
    pool: pool.length,
    due: { count: dueFocus.length, pen: Math.round(dueFocus.reduce((s, c) => s + c.amountPen, 0)) },
    projection: {
      today, months, obligations: Object.fromEntries(months.map((m) => [m, Math.round(obligationsOf(m))])), plans, mix,
      otherAvg: Math.round(avg(last3.map((h) => h.other))), received: { newSales: cur.newPen + cur.backPen, renewals: cur.renewalIncome - cur.backPen, other: cur.other },
      pace: Math.round(pace), ticket: Math.round(ticket), realRate: realRate / 100, arrears: Math.round(arrears), owedNow: Math.round(arrears + (oblig.get(month)?.pending ?? 0)), cash: cash?.pen ?? null, balances: Math.round(balances), showUp, goals,
      usualIncome: Math.round(avg(last3.map((h) => h.income))),
    },
    realRate, settledCount, cash,
    /** Cómo se reparten los otros ingresos por categoría */
    otherShare: last3.some((h) => h.other) ? shares(rows.filter((i) => !plan(i.category) && last3.some((h) => i.ymd.startsWith(h.month))).map((i) => ({ label: OTHER_LABELS[i.category] ?? "Otros", pen: i.pen }))) : [{ label: "Otros", share: 1 }],
    /** Meses anteriores con pagos pendientes (solo totales) */
    arrearsByMonth: [...oblig].filter(([k, o]) => k < month && o.pending > 1).sort(([a], [b]) => a.localeCompare(b)).map(([k, o]) => ({ month: k, pen: Math.round(o.pending) })),
    history,
    capture,
    trials: { recent, showUp: Math.round(showUp * 100), unmarked: tr.filter((t) => t.status === "SCHEDULED" && t.ymd < today).map((t) => ({ name: t.name, date: t.ymd, trainer: t.trainer })).reverse(),
      noShow: tr.filter((t) => t.status === "NO_SHOW" && t.ymd >= addDaysYmd(today, -45)).map((t) => ({ name: t.name, date: t.ymd })).reverse(),
      undecided: tr.filter((t) => t.status === "ATTENDED" && !t.won && !t.lost).map((t) => ({ name: t.name, date: t.ymd, trainer: t.trainer })).reverse(),
      reasons: Object.entries(tr.filter((t) => t.enrolled === false).reduce<Record<string, number>>((o, t) => ({ ...o, [t.reason ?? "Sin motivo"]: (o[t.reason ?? "Sin motivo"] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]) },
    base: { clients: open.length, monthly: Math.round(monthly), perClient: open.length ? Math.round(monthly / open.length) : 0 },
    /** No renovaron en los últimos 4 meses, o ya vencieron y siguen sin pagar */
    lost,
  }
}
export type SalesBoardData = Awaited<ReturnType<typeof getSalesBoard>>
