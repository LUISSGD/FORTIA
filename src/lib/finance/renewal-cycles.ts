import { prisma } from "@/lib/prisma"
import { calendarYmd } from "@/lib/calendar"
import { trainingPlanName } from "@/lib/training-pricing"
import { UNASSIGNED_TRAINER } from "@/lib/trainers"
import { todayYmd, diffDaysYmd } from "@/lib/coaching/dates"
import { renewalStatus, type CycleKind, type RenewalCycle } from "./renewal-rules"
import { monthRate, paymentTotal, type Currency, type Pay } from "./renewals"

// Renovaciones: cada plan pagado (membresía o paquete de personalizado) es un "ciclo" con fecha de inicio y de fin.
// Un ciclo se renueva cuando el mismo cliente hace la siguiente compra. Así se mide, para cada vencimiento,
// si renovó, cuántos días después (o antes) y por cuánto, y qué se perdió.

const clean = (c: { firstName: string; lastName: string }) => `${c.firstName} ${c.lastName}`.replace(/\s+/g, " ").replace(/\s\.$/, "").trim()
const cur = (c: string | null | undefined): Currency => (c === "USD" ? "USD" : "PEN")

export async function getRenewalCycles() {
  const today = todayYmd()
  const rate = await monthRate(today.slice(0, 7))
  const toPen = (n: number, c: Currency) => Math.round((c === "USD" ? n * rate : n) * 100) / 100

  const clients = await prisma.client.findMany({
    where: { partnerOfId: null },
    select: {
      id: true, firstName: true, lastName: true, trainer: true, isActive: true,
      partner: { select: { firstName: true, lastName: true } },
      renewalSkips: { select: { yearMonth: true } },
      payments: {
        where: { method: { not: "EXTENSION" } },
        orderBy: { paidAt: "asc" },
        select: { id: true, amount: true, concept: true, paidAt: true, periodStart: true, periodEnd: true, balanceDue: true, incomeId: true, income: { select: { category: true, currency: true } } },
      },
      trainingPlans: {
        select: {
          id: true, createdAt: true, currentPackStart: true, incomeId: true, pricePaid: true, tipoEntrenador: true, modalidad: true, tarifa: true, numPacks: true, clasesPerPack: true,
          sessions: { select: { scheduledDate: true } },
        },
      },
    },
  })

  const cycles: RenewalCycle[] = []
  for (const c of clients) {
    const name = c.partner ? `${clean(c)} y ${clean(c.partner)}` : clean(c)
    const pays = c.payments as (Pay & { id: string; periodStart: Date; periodEnd: Date })[]
    type Raw = Omit<RenewalCycle, "status" | "gapDays" | "daysSinceEnd" | "next" | "skipped" | "standby" | "warning" | "name" | "trainer" | "clientId">
    const raw: Raw[] = []
    const epIncomes = new Set(c.trainingPlans.map((t) => t.incomeId).filter(Boolean))

    // Paquetes de personalizado: del inicio a su última clase agendada
    for (const t of c.trainingPlans) {
      const dates = t.sessions.map((s) => s.scheduledDate).filter((d): d is Date => !!d).map(calendarYmd).sort()
      if (!dates.length) continue
      const linked = t.incomeId ? pays.find((p) => p.incomeId === t.incomeId) : undefined
      const amount = linked ? paymentTotal(linked, pays) : t.pricePaid
      const currency = cur(linked?.income?.currency)
      raw.push({ id: `pt:${t.id}`, kind: "PT", plan: trainingPlanName(t), start: calendarYmd(t.currentPackStart ?? t.createdAt), end: dates.at(-1)!, paidOn: linked ? calendarYmd(linked.paidAt) : calendarYmd(t.createdAt), amount, currency, amountPen: toPen(amount, currency) })
    }
    // Membresías: cada pago con su período (sin saldos ni pagos de paquetes ya contados)
    for (const p of pays) {
      const cat = p.income?.category
      if (cat && cat !== "MEMBERSHIP") continue
      if (!cat && !(p.concept ?? "").startsWith("Renovación")) continue
      if ((p.concept ?? "").startsWith("Saldo") || (p.incomeId && epIncomes.has(p.incomeId))) continue
      const amount = paymentTotal(p, pays)
      const currency = cur(p.income?.currency)
      raw.push({ id: `m:${p.id}`, kind: "MEMBERSHIP", plan: (p.concept ?? "Membresía").replace(/^Renovación /, "").replace(/ - .*$/, ""), start: calendarYmd(p.periodStart), end: calendarYmd(p.periodEnd), paidOn: calendarYmd(p.paidAt), amount, currency, amountPen: toPen(amount, currency) })
    }

    raw.sort((a, b) => a.paidOn.localeCompare(b.paidOn) || a.start.localeCompare(b.start))
    raw.forEach((r, i) => {
      const nx = raw.slice(i + 1).find((x) => x.paidOn > r.paidOn) ?? null
      const skipped = c.renewalSkips.some((s) => s.yearMonth === r.end.slice(0, 7))
      const nextPaidOn = nx && nx.paidOn <= today ? nx.paidOn : null
      const { status, gapDays } = renewalStatus({ end: r.end, nextPaidOn, today, gone: (!c.isActive || skipped) && !nextPaidOn })
      const warning = r.paidOn > today ? "Fecha de pago en el futuro: revisar" : gapDays !== null && gapDays < -60 ? "Renovó más de 2 meses antes de vencer: revisar fechas" : null
      cycles.push({
        ...r, clientId: c.id, name, trainer: c.trainer ?? UNASSIGNED_TRAINER.name, status, gapDays, daysSinceEnd: diffDaysYmd(today, r.end),
        next: nx && nextPaidOn ? { plan: nx.plan, kind: nx.kind, paidOn: nx.paidOn, amount: nx.amount, currency: nx.currency, amountPen: nx.amountPen, change: nx.kind !== r.kind ? "switch" : nx.amountPen > r.amountPen * 1.05 ? "up" : nx.amountPen < r.amountPen * 0.95 ? "down" : "same" } : null,
        skipped, standby: !c.isActive, warning,
      })
    })
  }
  cycles.sort((a, b) => a.end.localeCompare(b.end) || a.name.localeCompare(b.name))
  return { today, rate, cycles }
}

export { renewalSummary, type RenewalCycle, type RenewalStatus, type RenewalSummary } from "./renewal-rules"
