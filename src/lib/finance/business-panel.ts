import { prisma } from "@/lib/prisma"
import { calendarYmd } from "@/lib/calendar"
import { addDaysYmd, todayYmd } from "@/lib/coaching/dates"
import { getSamePerson } from "@/lib/app-settings"
import { getRenewalCycles } from "./renewal-cycles"
import { chance, monthRenewals, renewalOdds, type RenewalCycle } from "./renewal-rules"
import { getRenewalProjection } from "./renewals"
import { getSalesBoard, planLine, shares } from "./sales-goals"
import { addMonths, estimateBills } from "./sales-rules"
import { payRank, type Bill, type CashFlowInput } from "./cash-flow"

// Panel del negocio (solo ADMIN): deuda, cuánto falta vender, quién entró y quién se fue, y en qué se gasta.
// Usa los mismos cálculos que Objetivos de ventas y Renovaciones; aquí solo se agregan las personas y el detalle de los pagos.

const GROUPS: [string, RegExp][] = [
  ["Alquiler y edificio", /alquiler|mantenimiento|arbitrio/i],
  ["Sueldos y comisiones", /sueldo|comisi|afp|essalud|evalu/i],
  ["Impuestos (SUNAT)", /igv|pdt|detracci|renta/i],
  ["Marketing", /marketing|publicidad/i],
  ["Servicios y sistemas", /luz|internet|filtro|agua|harbiz|contab|apdayc/i],
]
const groupOf = (concept: string) => GROUPS.find(([, r]) => r.test(concept))?.[0] ?? "Otros"

export type PanelPerson = { clientId: string; name: string; plan: string; date: string; amount: number; note: string | null; /** Hoy: sigue con plan, le toca renovar o ya no está */ now?: "active" | "due" | "gone" }

/** `hidePayroll`: junta sueldos y comisiones en un solo concepto (para Fortia Chats, que no usa la sesión de la app). */
export async function getBusinessPanel({ hidePayroll = false } = {}) {
  const today = todayYmd(), month = today.slice(0, 7)
  const next = addMonths(month, 1)
  const [board, { cycles, rate }, current, balancesNow, balancesNext, incomes, expenses] = await Promise.all([
    getSalesBoard(),
    getRenewalCycles(),
    getSamePerson(),
    getRenewalProjection(month).then((p) => p.balances),
    getRenewalProjection(next).then((p) => p.balances),
    prisma.income.findMany({
      where: { clientId: { not: null }, category: { in: ["MEMBERSHIP", "PERSONAL_TRAINING"] }, amount: { gt: 0 } },
      select: { clientId: true, amount: true, currency: true, date: true, client: { select: { firstName: true, lastName: true } } },
    }),
    prisma.monthlyExpense.findMany({ select: { concept: true, amount: true, currency: true, exchangeRate: true, month: true, year: true, status: true, paidAt: true } }),
  ])
  const odds = renewalOdds(cycles, today)

  // ── Personas. Los ciclos vienen ordenados por fecha de fin
  const byClient = new Map<string, RenewalCycle[]>()
  for (const c of cycles) byClient.set(c.clientId, [...(byClient.get(c.clientId) ?? []), c])
  const isOpen = (c: RenewalCycle) => !c.next && (c.status === "upcoming" || c.status === "overdue")
  const openOf = (id: string) => byClient.get(id)?.find(isOpen)
  // Hay personas con dos fichas: si alguna está vigente, no se fue; si la otra es anterior, no es nueva sino que volvió
  const key = (n: string) => n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim()
  const openNames = new Set(cycles.filter(isOpen).map((c) => key(c.name)))
  const firstByName = new Map<string, string>()
  for (const c of cycles) if (c.paidOn < (firstByName.get(key(c.name)) ?? "9")) firstByName.set(key(c.name), c.paidOn)
  const now = (id: string): PanelPerson["now"] => {
    const open = openOf(id)
    return !open ? "gone" : open.status === "overdue" ? "due" : "active"
  }

  // Entraron: primer pago de plan de cada alumno (el monto es todo lo que pagó ese mes)
  const paid = incomes.map((i) => ({ ...i, id: current(i.clientId!), ymd: calendarYmd(i.date), pen: i.currency === "USD" ? i.amount * rate : i.amount })).filter((i) => i.ymd <= today).sort((a, b) => a.ymd.localeCompare(b.ymd))
  const joined = new Map<string, PanelPerson>()
  for (const i of paid) {
    const p = joined.get(i.id)
    if (p) { if (p.date.slice(0, 7) === i.ymd.slice(0, 7)) p.amount += i.pen; continue }
    const mine = byClient.get(i.id) ?? []
    joined.set(i.id, {
      clientId: i.id, date: i.ymd, amount: i.pen, note: null, now: now(i.id),
      name: mine[0]?.name ?? `${i.client?.firstName ?? ""} ${i.client?.lastName ?? ""}`.replace(/\s+/g, " ").trim(),
      plan: (mine.find((c) => c.paidOn === i.ymd) ?? mine[0])?.plan ?? "",
    })
  }
  for (const p of joined.values()) {
    if (openNames.has(key(p.name)) && p.now === "gone") p.now = "active"
    if ((firstByName.get(key(p.name)) ?? "9") < addDaysYmd(p.date, -30)) p.note = "Volvió: ya había sido alumno"
  }
  // Se fueron: su último plan terminó, no renovó y no tiene otro abierto. Cada persona sale una sola vez.
  const gone = [...byClient.values()].flatMap((list) => {
    const last = list.at(-1)!
    return last.status === "lost" && last.end <= today && !openNames.has(key(last.name)) && !openOf(current(last.clientId))
      ? [{ clientId: last.clientId, name: last.name, plan: last.plan, date: last.end, amount: last.amountPen, note: last.skipReason }] : []
  })
  const lastGone = gone.filter((g) => !gone.some((x) => x !== g && key(x.name) === key(g.name) && x.date > g.date))
  const renewed = cycles.filter((c) => c.next).map((c) => ({
    clientId: c.clientId, name: c.name, plan: c.next!.plan, date: c.next!.paidOn, amount: c.next!.amountPen, end: c.end,
    note: c.gapDays! > 30 ? `Volvió ${c.gapDays} días después` : c.gapDays! > 3 ? `Pagó ${c.gapDays} días tarde` : null,
  }))
  const due = cycles.filter((c) => !c.next && (c.status === "upcoming" || c.status === "overdue") && c.amountPen > 0).map((c) => ({
    clientId: c.clientId, name: c.name, plan: c.plan, date: c.end, amount: c.amountPen, chance: chance(c, odds, today),
    note: c.promise ? `Dijo que paga el ${c.promise.slice(8)}/${c.promise.slice(5, 7)}` : c.status === "overdue" ? `Venció hace ${c.daysSinceEnd} ${c.daysSinceEnd === 1 ? "día" : "días"}` : null,
  }))

  const inMonth = <T extends { date: string }>(list: T[], m: string) => list.filter((p) => p.date.startsWith(m))
  const people = [...board.history.map((h) => h.month), addMonths(month, 1)].map((m) => ({
    month: m, joined: inMonth([...joined.values()], m), gone: inMonth(lastGone, m), renewed: renewed.filter((r) => r.end.startsWith(m)), due: inMonth(due, m),
  }))
  // De los que entraron en los meses ya cerrados, cuántos siguen
  const cohort = people.filter((p) => p.month < month).flatMap((p) => p.joined)

  // ── Cómo va el mes: lo que hay que pagar, lo que entró y lo que falta cobrar (este mes y el siguiente)
  const cur = board.history.at(-1)!
  const status = [month, next].map((m) => {
    const { rows } = monthRenewals(cycles, odds, today, m)
    const pick = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).map((r) => ({ clientId: r.clientId, name: r.name, amount: r.value, date: r.group === "later" ? r.promise! : r.group === "renewed" ? r.next!.paidOn : r.end, promised: r.group === "later", late: r.group === "open" && r.end < today, expected: r.expected })).sort((a, b) => a.date.localeCompare(b.date))
    const paid = pick((r) => r.group === "renewed")
    const income = m === month ? { renewals: cur.renewalIncome, newSales: cur.newPen, other: cur.other } : { renewals: 0, newSales: 0, other: 0 }
    return {
      month: m, goal: Math.round(board.projection.obligations[m] ?? 0), income,
      paid, toCollect: pick((r) => !r.elsewhere && (r.group === "open" || r.group === "later")), moved: pick((r) => r.elsewhere), lost: pick((r) => r.group === "no"),
      /** Cobrado este mes por planes que vencieron otro mes y saldos */
      otherRenewals: Math.max(0, Math.round(income.renewals - paid.filter((p) => p.date.startsWith(m)).reduce((s, p) => s + p.amount, 0))),
      balances: (m === month ? balancesNow : balancesNext).map((b) => ({ clientId: b.clientId, name: b.name, amount: b.amountPen, date: b.dueDate })),
    }
  })

  // ── Pagos: qué se debe hoy (por concepto) y en qué se va un mes normal
  const allRows = expenses.map((e) => ({ ...e, ym: `${e.year}-${String(e.month).padStart(2, "0")}`, pen: e.currency === "USD" ? e.amount * (e.exchangeRate ?? rate) : e.amount }))
  const rows = allRows.filter((e) => e.pen > 1)
  const concept = (c: string) => (hidePayroll && /sueldo|comisi|evalu/i.test(c) ? "Sueldos y comisiones del equipo" : c)
  const owed = new Map<string, { concept: string; months: string[]; pen: number }>()
  for (const e of rows.filter((e) => e.ym <= month && e.status !== "PAGADO").sort((a, b) => a.ym.localeCompare(b.ym))) {
    const o = owed.get(concept(e.concept)) ?? { concept: concept(e.concept), months: [], pen: 0 }
    if (!o.months.includes(e.ym)) o.months.push(e.ym)
    o.pen += e.pen
    owed.set(o.concept, o)
  }
  // Obligaciones pagadas este mes: cuánto fue para pagos de este mes y cuánto para atrasados
  const paidNow = rows.filter((e) => e.status === "PAGADO" && e.paidAt && calendarYmd(e.paidAt).startsWith(month))
  const used = { current: Math.round(paidNow.filter((e) => e.ym === month).reduce((s, e) => s + e.pen, 0)), previous: Math.round(paidNow.filter((e) => e.ym < month).reduce((s, e) => s + e.pen, 0)) }
  const costs = new Map<string, number>()
  for (const e of rows.filter((e) => e.ym === board.focus)) costs.set(groupOf(e.concept), (costs.get(groupOf(e.concept)) ?? 0) + e.pen)

  // ── Flujo de caja por concepto
  // Llega hasta diciembre del año del próximo mes (o hasta donde llega la proyección, si es más lejos)
  const months = [...board.projection.months]
  while (months.at(-1)! < `${next.slice(0, 4)}-12`) months.push(addMonths(months.at(-1)!, 1))
  const estimated = estimateBills(allRows, months.slice(1))
  const future = [...allRows, ...estimated].filter((e) => e.pen > 1 && e.ym > month && months.includes(e.ym))
  const bills = new Map<string, Bill>()
  for (const e of future) {
    const b = bills.get(concept(e.concept)) ?? { concept: concept(e.concept), group: groupOf(e.concept), byMonth: {} }
    b.byMonth[e.ym] = (b.byMonth[e.ym] ?? 0) + e.pen
    bills.set(b.concept, b)
  }
  // Reparto de la venta nueva por tipo de plan: lo que pagaron al entrar los alumnos de los últimos 120 días
  const newest = [...joined.values()].filter((p) => p.date >= addDaysYmd(today, -120))
  const flow: CashFlowInput = {
    projection: { ...board.projection, months, obligations: Object.fromEntries(months.map((m, k) => [m, k ? Math.round(future.filter((e) => e.ym === m).reduce((s, e) => s + e.pen, 0)) : board.projection.obligations[m]])) },
    estimated: months.filter((m) => estimated.some((e) => e.ym === m)),
    salesShare: newest.length ? shares(newest.map((p) => ({ label: planLine(p.plan), pen: p.amount }))) : [{ label: "Todos los planes", share: 1 }], otherShare: board.otherShare,
    bills: [...bills.values()].sort((a, b) => Object.values(b.byMonth)[0] - Object.values(a.byMonth)[0]),
    owed: rows.filter((e) => e.ym <= month && e.status !== "PAGADO").map((e) => ({ concept: concept(e.concept), month: e.ym, pen: e.pen, rank: payRank(e.concept) }))
      .sort((a, b) => a.rank - b.rank || a.month.localeCompare(b.month) || a.concept.localeCompare(b.concept)),
  }

  return {
    flow, today, month, status, used, focus: board.focus, goals: board.goals, projection: board.projection, realRate: board.realRate, settledCount: board.settledCount, cash: board.cash,
    history: board.history, base: board.base, arrearsByMonth: board.arrearsByMonth, trials: board.trials.recent, trialsFrom: addDaysYmd(today, -90),
    people, stay: { joined: cohort.length, still: cohort.filter((p) => p.now !== "gone").length },
    owed: [...owed.values()].map((o) => ({ ...o, pen: Math.round(o.pen) })).sort((a, b) => b.pen - a.pen),
    costs: [...costs].map(([label, pen]) => ({ label, pen: Math.round(pen) })).sort((a, b) => b.pen - a.pen),
  }
}
export type BusinessPanelData = Awaited<ReturnType<typeof getBusinessPanel>>
