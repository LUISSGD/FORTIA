import { prisma } from "@/lib/prisma"
import { addCalendarDays, calendarDate, calendarYmd } from "@/lib/calendar"
import { diffDaysYmd, formatYmdLong, todayYmd } from "@/lib/coaching/dates"
import { normalizePhone } from "@/lib/phone"
import { whatsappUrl } from "@/lib/utils"
import { getAllBalances, RENEWAL_SELECT, renewalPrice } from "./renewals"
import { getPtPanel } from "@/lib/coaching/pt-panel"
import type { Currency } from "./renewals"
import { balanceStep, fillMessage, nextAction, ptStep, REACTIVATE_FROM, REACTIVATE_TO, renewalStep, RENEWAL_PRE_DAYS, templateKey, TEMPLATES, type Area, type Kind, type Record_, type Step } from "./collection-rules"

// Cobranza: a quién escribir hoy por su renovación o su saldo, separada en dos vías que no se mezclan:
// - Membresías: van por la fecha de vencimiento (5 días antes, el día, y cada semana si ya venció).
// - Personalizados: van por las clases que le quedan del paquete (panel de Entrena. Personal), no por fecha. El mensaje lo envía Luis desde su WhatsApp;
// aquí solo se registra a quién ya se le escribió.

export type CollectionItem = {
  id: string
  clientId: string
  name: string
  phone: string | null
  kind: Kind
  area: Area
  step: Step
  cycleKey: string
  plan: string
  dueDate: string | null
  daysLeft: number | null
  amount: number
  currency: Currency
  standby: boolean
  /** Fecha en que prometió pagar (si hay una promesa registrada en este ciclo) */
  promiseDate: string | null
  /** Último día en que se le escribió por este ciclo */
  lastContact: string | null
  /** Solo personalizados: clases que le quedan del paquete */
  classesLeft: number | null
  waUrl: string | null
  /** Mensaje de WhatsApp ya escrito (el mismo del enlace) */
  message: string
}

const short = (c: { firstName: string; lastName: string }) => `${c.firstName} ${c.lastName}`.replace(/\s+/g, " ").replace(/\s\.$/, "").trim()
const money = (n: number, c: Currency) => `${c === "USD" ? "US$" : "S/"} ${n.toLocaleString("es-PE", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`

export async function getTemplates() {
  const saved = new Map((await prisma.messageTemplate.findMany()).map((t) => [t.key, t.text]))
  return TEMPLATES.map((t) => ({ ...t, text: saved.get(t.key) ?? t.text, edited: saved.has(t.key) }))
}

export async function getCollections() {
  const today = todayYmd()
  const [clients, balances, templates, pt] = await Promise.all([
    prisma.client.findMany({
      where: {
        // La 2ª persona de una pareja comparte la membresía de la ficha principal
        partnerOfId: null,
        membershipEnd: { gte: calendarDate(addCalendarDays(today, -REACTIVATE_TO - 1)), lte: calendarDate(addCalendarDays(today, RENEWAL_PRE_DAYS + 60)) },
        OR: [{ membershipPlan: { isNot: null } }, { trainingPlans: { some: {} } }],
      },
      select: {
        id: true, firstName: true, lastName: true, phone: true, isActive: true, membershipEnd: true,
        ...RENEWAL_SELECT,
        renewalSkips: { select: { yearMonth: true } },
      },
    }),
    getAllBalances(),
    getTemplates(),
    getPtPanel({ withMoney: true }),
  ])
  const balanceClients = await prisma.client.findMany({ where: { id: { in: balances.map((b) => b.clientId) } }, select: { id: true, firstName: true, lastName: true, phone: true, isActive: true } })

  const ids = [...new Set([...clients.map((c) => c.id), ...balances.map((b) => b.clientId), ...pt.rows.map((r) => r.clientId)])]
  const follow = await prisma.followUp.findMany({ where: { clientId: { in: ids } } })
  const recordsOf = (clientId: string, kind: Kind, cycleKey: string): Record_[] =>
    follow
      .filter((f) => f.clientId === clientId && f.kind === kind && f.cycleKey === cycleKey)
      .map((f) => ({ step: f.step, outcome: f.outcome, promiseYmd: f.promiseDate ? calendarYmd(f.promiseDate) : null, atYmd: calendarYmd(f.at) }))
  const textOf = new Map(templates.map((t) => [t.key, t.text]))

  const items: CollectionItem[] = []
  // Nadie se pierde: lo de hoy (items), los que prometieron pagar más adelante (waiting) y a quienes ya se les escribió
  // y no han pagado (contacted). Los dos últimos se muestran en la misma lista, más abajo.
  const waiting: CollectionItem[] = []
  const contacted: CollectionItem[] = []
  const add = (base: Omit<CollectionItem, "id" | "step" | "waUrl" | "message" | "phone" | "promiseDate" | "lastContact"> & { firstName: string; phone: string | null }, natural: Exclude<Step, "PROMISE"> | null) => {
    const { firstName, ...b } = base
    const recs = recordsOf(b.clientId, b.kind, b.cycleKey)
    const next = nextAction({ natural, records: recs, today })
    const dismissed = recs.some((r) => r.outcome === "DISMISSED")
    const lastContact = recs.filter((r) => r.outcome === "SENT").map((r) => r.atYmd).sort().at(-1) ?? null
    const promise = recs.filter((r) => r.outcome === "PROMISED" && r.promiseYmd).sort((x, y) => y.atYmd.localeCompare(x.atYmd) || y.promiseYmd!.localeCompare(x.promiseYmd!))[0]
    if (!next.step && !next.waiting && (!natural || dismissed)) return
    // Mensaje: el del paso de hoy; si está esperando, el recordatorio que corresponde a su fecha
    const msgStep: Step = next.step ?? natural ?? (b.daysLeft !== null && b.daysLeft > 0 ? "PRE" : "LATE")
    const phone = normalizePhone(b.phone)
    const message = fillMessage(textOf.get(templateKey(b.kind, msgStep)) ?? "", {
      nombre: firstName.trim(),
      plan: b.plan,
      fecha: b.dueDate ? formatYmdLong(b.dueDate).toLowerCase() : "los próximos días",
      monto: money(b.amount, b.currency),
      clases: b.classesLeft === null ? "" : `${b.classesLeft} ${b.classesLeft === 1 ? "clase" : "clases"}`,
    })
    const item = { ...b, id: `${b.kind}:${b.cycleKey}:${b.clientId}`, phone, message, waUrl: phone ? whatsappUrl(phone, message) : null, promiseDate: promise?.promiseYmd ?? null, lastContact }
    // step = el registro que se actualiza al tocar los botones (en una promesa, la misma promesa, para cambiarle la fecha)
    if (next.step) items.push({ ...item, step: next.step })
    else if (next.waiting) waiting.push({ ...item, step: (promise?.step ?? msgStep) as Step, promiseDate: next.waiting })
    else contacted.push({ ...item, step: natural! })
  }

  for (const c of clients) {
    const dueDate = calendarYmd(c.membershipEnd!)
    const daysLeft = diffDaysYmd(dueDate, today)
    const skipped = c.renewalSkips.some((s) => s.yearMonth === dueDate.slice(0, 7))
    const { price, currency, planName, isTraining } = renewalPrice(c)
    // Su último plan es un paquete personalizado: se cobra por clases, en la vía de personalizados
    if (isTraining) continue
    const natural = renewalStep(daysLeft, !c.isActive || skipped)
    if (skipped && natural === null) continue
    add({ clientId: c.id, firstName: c.firstName, name: short(c), phone: c.phone, kind: "RENEWAL", area: "MEMBERSHIP", cycleKey: dueDate, plan: planName, dueDate, daysLeft, amount: price, currency, standby: !c.isActive, classesLeft: null }, natural)
  }
  // En stand-by ya no se le cobra: como en membresías, solo sale "para reactivar" (7 a 60 días después de terminar)
  const standbyIds = new Set((await prisma.client.findMany({ where: { id: { in: pt.rows.map((r) => r.clientId) }, isActive: false }, select: { id: true } })).map((c) => c.id))
  for (const r of pt.rows) {
    const gone = standbyIds.has(r.clientId)
    const since = r.state === "ended" && r.daysToLast !== null ? -r.daysToLast : null
    const natural = gone ? (r.state === "ended" && since !== null && since >= REACTIVATE_FROM && since <= REACTIVATE_TO ? "REACTIVATE" : null) : ptStep(r.state, since)
    // Prometió pagar: sigue en la lista hasta que pague, aunque el paquete tenga clases sin marcar ("check") y por eso no toque renovar.
    // Pasada la fecha, se le recuerda cada semana como a un vencido
    const promised = recordsOf(r.clientId, "PT", r.planId).some((x) => x.outcome === "PROMISED")
    if (!natural && !promised) continue
    const step = natural ?? (r.state === "check" && !gone ? "LATE" : null)
    add({ clientId: r.clientId, firstName: r.firstName, name: r.name, phone: r.phone, kind: "PT", area: "PT", cycleKey: r.planId, plan: r.plan, dueDate: r.last, daysLeft: r.daysToLast, amount: r.price ?? 0, currency: r.currency, standby: gone, classesLeft: r.remaining }, step)
  }
  for (const b of balances) {
    const c = balanceClients.find((x) => x.id === b.clientId)
    if (!c) continue
    const daysLeft = b.dueDate ? diffDaysYmd(b.dueDate, today) : null
    add({ clientId: c.id, firstName: c.firstName, name: short(c), phone: c.phone, kind: "BALANCE", area: b.isTraining ? "PT" : "MEMBERSHIP", cycleKey: b.paymentId, plan: b.concept.replace(/^Renovación /, ""), dueDate: b.dueDate, daysLeft, amount: b.amount, currency: b.currency, standby: !c.isActive, classesLeft: null }, balanceStep(daysLeft))
  }

  // Dentro de cada grupo, primero lo más urgente; en "reactivar", los que vencieron hace menos
  // En personalizados por terminar, primero a quien le quedan menos clases
  items.sort((a, b) => (a.kind === "PT" && b.kind === "PT" && a.step === "PRE" && b.step === "PRE" ? (a.classesLeft ?? 0) - (b.classesLeft ?? 0) : a.step === "REACTIVATE" && b.step === "REACTIVATE" ? (b.daysLeft ?? 0) - (a.daysLeft ?? 0) : (a.daysLeft ?? -999) - (b.daysLeft ?? -999)))
  waiting.sort((a, b) => a.promiseDate!.localeCompare(b.promiseDate!))
  contacted.sort((a, b) => (a.lastContact ?? "").localeCompare(b.lastContact ?? ""))

  const [noPhone, recent] = await Promise.all([
    prisma.client.findMany({ where: { isActive: true, partnerOfId: null }, select: { id: true, firstName: true, lastName: true, phone: true }, orderBy: { firstName: "asc" } }),
    prisma.followUp.findMany({ where: { step: { notIn: ["MID", "TEN"] }, at: { gte: new Date(Date.now() - 3 * 86_400_000) } }, orderBy: { at: "desc" }, take: 30, include: { client: { select: { firstName: true, lastName: true } } } }),
  ])

  return {
    today,
    items,
    waiting,
    contacted,
    templates,
    totalActive: noPhone.length,
    noPhone: noPhone.filter((c) => !normalizePhone(c.phone)).map((c) => ({ id: c.id, name: short(c), phone: c.phone ?? "" })),
    recent: recent.map((f) => ({ id: f.id, name: short(f.client), step: f.step, kind: f.kind, outcome: f.outcome, at: calendarYmd(f.at), by: f.createdByName })),
  }
}
