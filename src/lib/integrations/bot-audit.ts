import { prisma } from "@/lib/prisma"
import { addCalendarDays, calendarDate, calendarYmd } from "@/lib/calendar"
import { diffDaysYmd } from "@/lib/coaching/dates"
import { normalizePhone } from "@/lib/phone"
import { getCollections } from "@/lib/finance/collections"
import { RENEWAL_SELECT, renewalPrice } from "@/lib/finance/renewals"
import { LATE_REPEAT_DAYS, REACTIVATE_FROM, REACTIVATE_TO, RENEWAL_PRE_DAYS, renewalStep } from "@/lib/finance/collection-rules"

// Revisión por persona de los avisos de membresía del bot: para cada alumno que venció hace ≤60 días o vence en
// los próximos 5, dice si hoy le toca aviso, cuándo le tocará o por qué no recibirá ninguno.
// Usa las mismas reglas que Cobranza (getCollections) y el bot (solo pasos de membresía, sin Elite Athlete).

export type AuditRow = {
  clientId: string
  name: string
  plan: string
  dueDate: string
  daysLeft: number
  /** "today" = le toca hoy · "later" = le tocará más adelante · "never" = no recibirá aviso automático */
  status: "today" | "later" | "never"
  detail: string
}

const STEP_LABEL: Record<string, string> = { PRE: "antes de vencer", DUE: "vence hoy", LATE: "vencido", REACTIVATE: "te extrañamos" }
const BOT_STEPS = new Set(["PRE", "DUE", "LATE", "REACTIVATE"])
const short = (c: { firstName: string; lastName: string }) => `${c.firstName} ${c.lastName}`.replace(/\s+/g, " ").replace(/\s\.$/, "").trim()
const dm = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim()

/** Planes sin avisos automáticos del bot (debe coincidir con RENEWALS_SKIP_PLANS del bot) */
export const BOT_SKIP_PLANS = (process.env.BOT_SKIP_PLANS ?? "Elite Athlete").split(",").map((s) => s.trim()).filter(Boolean)
const skipped = (plan: string) => BOT_SKIP_PLANS.some((s) => norm(plan).includes(norm(s)))

export async function botAudit(): Promise<{ today: string; rows: AuditRow[] }> {
  const { today, items } = await getCollections()
  const dueToday = new Map(items.filter((i) => i.kind === "RENEWAL" && BOT_STEPS.has(i.step)).map((i) => [i.clientId, i]))

  const clients = await prisma.client.findMany({
    where: {
      partnerOfId: null,
      membershipEnd: { gte: calendarDate(addCalendarDays(today, -REACTIVATE_TO)), lte: calendarDate(addCalendarDays(today, RENEWAL_PRE_DAYS)) },
    },
    select: { id: true, firstName: true, lastName: true, phone: true, isActive: true, membershipEnd: true, membershipPlanId: true, ...RENEWAL_SELECT, renewalSkips: { select: { yearMonth: true } } },
  })
  const follow = await prisma.followUp.findMany({ where: { clientId: { in: clients.map((c) => c.id) }, kind: "RENEWAL" } })

  const rows: AuditRow[] = clients.map((c) => {
    const dueDate = calendarYmd(c.membershipEnd!)
    const daysLeft = diffDaysYmd(dueDate, today)
    const { planName, isTraining } = renewalPrice(c)
    const base = { clientId: c.id, name: short(c), plan: planName, dueDate, daysLeft }
    const records = follow.filter((f) => f.clientId === c.id && f.cycleKey === dueDate)
    const lastSent = records.map((f) => calendarYmd(f.at)).sort().at(-1)
    const by = records.sort((a, b) => +b.at - +a.at)[0]?.createdByName

    if (!c.membershipPlanId && !isTraining) return { ...base, status: "never", detail: "Su ficha no tiene plan de membresía asignado: Cobranza no la ve" }
    if (isTraining) return { ...base, status: "never", detail: "Su último plan es personalizado: va por clases (Cobranza → Personalizados), el bot no escribe" }
    if (skipped(planName)) return { ...base, status: "never", detail: `${planName.split("—")[0].trim()}: sin avisos automáticos (por ahora)` }
    if (!normalizePhone(c.phone)) return { ...base, status: "never", detail: "Sin celular válido en su ficha" }
    if (records.some((r) => r.outcome === "DISMISSED")) return { ...base, status: "never", detail: "Marcado como \"no renueva\" en Cobranza" }

    const hit = dueToday.get(c.id)
    if (hit) return { ...base, status: "today", detail: `Hoy: aviso "${STEP_LABEL[hit.step]}"` }

    const promise = records.filter((r) => r.outcome === "PROMISED" && r.promiseDate).map((r) => calendarYmd(r.promiseDate!)).sort().at(-1)
    if (promise && promise > today) return { ...base, status: "later", detail: `Prometió pagar el ${dm(promise)}: ese día lo ve Luis` }

    const gone = !c.isActive || c.renewalSkips.some((s) => s.yearMonth === dueDate.slice(0, 7))
    const natural = renewalStep(daysLeft, gone)
    if (gone && daysLeft > -REACTIVATE_FROM) {
      return { ...base, status: "later", detail: `En stand-by: recibirá "te extrañamos" el ${dm(addCalendarDays(dueDate, REACTIVATE_FROM))}` }
    }
    if (natural === "LATE" && lastSent) {
      return { ...base, status: "later", detail: `Ya se le escribió el ${dm(lastSent)}${by ? ` (${by})` : ""}: le toca de nuevo el ${dm(addCalendarDays(lastSent, LATE_REPEAT_DAYS))}` }
    }
    if (natural && records.some((r) => r.step === natural)) {
      return { ...base, status: "later", detail: `Ya recibió el aviso "${STEP_LABEL[natural]}" el ${dm(lastSent!)}${by ? ` (${by})` : ""}` }
    }
    if (!natural) return { ...base, status: "later", detail: `Recibirá "antes de vencer" el ${dm(addCalendarDays(dueDate, -RENEWAL_PRE_DAYS))}` }
    return { ...base, status: "later", detail: "Cobranza no lo propone hoy" }
  })

  const order = { today: 0, later: 1, never: 2 }
  rows.sort((a, b) => order[a.status] - order[b.status] || a.daysLeft - b.daysLeft)
  return { today, rows }
}
