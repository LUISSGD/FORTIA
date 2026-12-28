import { prisma } from "@/lib/prisma"
import { calendarYmd } from "@/lib/calendar"
import { trainingPlanName } from "@/lib/training-pricing"
import { UNASSIGNED_TRAINER } from "@/lib/trainers"
import { addDaysYmd, todayYmd, diffDaysYmd } from "@/lib/coaching/dates"
import { renewalStatus, renewalSummary, type CycleKind, type RenewalCycle } from "./renewal-rules"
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
      id: true, firstName: true, lastName: true, trainer: true, isActive: true, phone: true, membershipEnd: true, membershipPlanId: true,
      followUps: { where: { kind: { in: ["RENEWAL", "PT"] } }, select: { kind: true, step: true, cycleKey: true, outcome: true, promiseDate: true, at: true, note: true } },
      partner: { select: { firstName: true, lastName: true } },
      renewalSkips: { select: { yearMonth: true, reason: true } },
      payments: {
        where: { method: { not: "EXTENSION" } },
        orderBy: { paidAt: "asc" },
        select: { id: true, amount: true, concept: true, paidAt: true, periodStart: true, periodEnd: true, balanceDue: true, balancePaidAt: true, incomeId: true, income: { select: { category: true, currency: true } } },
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
    type Raw = Omit<RenewalCycle, "status" | "gapDays" | "daysSinceEnd" | "next" | "skipped" | "skipReason" | "promise" | "lastContact" | "track" | "mid" | "thinkingOn" | "phone" | "planId" | "standby" | "warning" | "name" | "trainer" | "clientId">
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

    // Un paquete Elite cobrado como membresía y además creado como paquete (sin pago vinculado) es la misma compra:
    // se queda el paquete (sus fechas son las clases reales) con el monto y la fecha del pago.
    const linkedIds = new Set(c.trainingPlans.filter((t) => t.incomeId && pays.some((p) => p.incomeId === t.incomeId)).map((t) => `pt:${t.id}`))
    for (const pt of raw.filter((r) => r.kind === "PT" && !linkedIds.has(r.id))) {
      const twin = raw
        .filter((r) => r.kind === "MEMBERSHIP" && /elite/i.test(r.plan))
        .map((r) => ({ r, d: Math.min(Math.abs(diffDaysYmd(r.start, pt.start)), Math.abs(diffDaysYmd(r.paidOn, pt.paidOn))) }))
        .filter((x) => x.d <= 14)
        .sort((x, y) => x.d - y.d)[0]?.r
      if (!twin) continue
      Object.assign(pt, { paidOn: twin.paidOn, amount: twin.amount, currency: twin.currency, amountPen: twin.amountPen })
      raw.splice(raw.indexOf(twin), 1)
    }

    // Dos pagos registrados el mismo día por el mismo período = un solo vencimiento (se cuenta una vez)
    for (let i = raw.length - 1; i > 0; i--) if (raw.slice(0, i).some((x) => x.kind === raw[i].kind && x.paidOn === raw[i].paidOn && x.start === raw[i].start && x.end === raw[i].end)) raw.splice(i, 1)

    // Fecha de pago en el futuro (mal escrita): se usa el inicio del plan, para no dar por perdido a quien sí renovó
    const wrongDate = new Set(raw.filter((r) => r.paidOn > today).map((r) => r.id))
    for (const r of raw) if (wrongDate.has(r.id)) r.paidOn = r.start < today ? r.start : today

    raw.sort((a, b) => a.paidOn.localeCompare(b.paidOn) || a.start.localeCompare(b.start))
    // El vencimiento de la ficha manda en la última membresía (extensiones o plan más largo que el período del pago)
    const lastRaw = raw.at(-1), fileEnd = c.membershipEnd ? calendarYmd(c.membershipEnd) : null
    if (lastRaw?.kind === "MEMBERSHIP" && c.isActive && fileEnd && fileEnd > lastRaw.end && diffDaysYmd(fileEnd, lastRaw.end) <= 200) lastRaw.end = fileEnd
    // Misma regla que Cobranza para saber si va por fecha (membresía) o por clases (paquete)
    const lastPack = [...c.trainingPlans].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0]
    const lastMembership = [...pays].reverse().find((p) => p.income?.category === "MEMBERSHIP" && !(p.concept ?? "").startsWith("Saldo"))
    const byClasses = !!lastPack && (!lastMembership || lastPack.createdAt >= lastMembership.paidAt)
    raw.forEach((r, i) => {
      const nx = raw.slice(i + 1).find((x) => x.paidOn > r.paidOn) ?? null
      const isLast = i === raw.length - 1
      const track: RenewalCycle["track"] = isLast && byClasses ? { kind: "PT", key: lastPack.id } : { kind: "RENEWAL", key: isLast && fileEnd ? fileEnd : r.end }
      const follow = c.followUps.filter((f) => f.cycleKey === track.key || f.cycleKey === r.end || (isLast && f.cycleKey === fileEnd))
      const promised = follow.filter((f) => f.outcome === "PROMISED" && f.promiseDate).sort((a, b) => b.at.getTime() - a.at.getTime())[0]
      const promise = promised ? calendarYmd(promised.promiseDate!) : null
      const lastContact = follow.filter((f) => f.outcome === "SENT").map((f) => calendarYmd(f.at)).sort().at(-1) ?? null
      const mid = follow.find((f) => f.step === "MID"), ten = follow.find((f) => f.step === "TEN")
      const skip = c.renewalSkips.find((s) => s.yearMonth === r.end.slice(0, 7) || (isLast && !!fileEnd && fileEnd > r.end && s.yearMonth === fileEnd.slice(0, 7)))
      const skipped = !!skip || (track.kind === "PT" && follow.some((f) => f.outcome === "DISMISSED"))
      const nextPaidOn = nx && nx.paidOn <= today ? nx.paidOn : null
      const { status, gapDays } = renewalStatus({ end: r.end, nextPaidOn, today, gone: (!c.isActive || skipped) && !nextPaidOn, promise: skipped ? null : promise })
      const warning = wrongDate.has(r.id) ? "Fecha de pago en el futuro: revisar" : gapDays !== null && gapDays < -60 ? "Renovó más de 2 meses antes de vencer: revisar fechas" : null
      cycles.push({
        ...r, clientId: c.id, name, trainer: c.trainer ?? UNASSIGNED_TRAINER.name, status, gapDays, daysSinceEnd: diffDaysYmd(today, r.end),
        next: nx && nextPaidOn ? { plan: nx.plan, kind: nx.kind, paidOn: nx.paidOn, amount: nx.amount, currency: nx.currency, amountPen: nx.amountPen, change: nx.kind !== r.kind ? "switch" : nx.amountPen > r.amountPen * 1.05 ? "up" : nx.amountPen < r.amountPen * 0.95 ? "down" : "same" } : null,
        skipped, skipReason: skip?.reason ?? null, promise: nextPaidOn || skipped ? null : promise, lastContact, track, mid: mid ? { ok: mid.outcome === "GOOD", note: mid.note } : null, thinkingOn: ten ? calendarYmd(ten.at) : null, phone: c.phone, planId: c.membershipPlanId, standby: !c.isActive, warning,
      })
    })
  }
  cycles.sort((a, b) => a.end.localeCompare(b.end) || a.name.localeCompare(b.name))
  return { today, rate, cycles }
}

/**
 * % que de verdad renueva: vencimientos de hace 30 a 120 días, ya resueltos. Los más recientes no se usan porque
 * todavía pueden renovar. Con esto se proyecta lo que va a entrar, en vez de contar el 100 %.
 */
export function realRenewalRate(cycles: RenewalCycle[], today: string) {
  const s = renewalSummary(cycles.filter((c) => c.end <= addDaysYmd(today, -30) && c.end > addDaysYmd(today, -120)))
  return { rate: s.rate ?? 60, count: s.renewed + s.lost }
}

export { renewalSummary, type RenewalCycle, type RenewalStatus, type RenewalSummary } from "./renewal-rules"
