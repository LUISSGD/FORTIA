import { whatsappUrl } from "@/lib/utils"
import { normalizePhone } from "@/lib/phone"
import { formatYmdLong } from "@/lib/coaching/dates"
import { fillMessage, TEMPLATES } from "./collection-rules"
import { getTemplates } from "./collections"
import { getRenewalCycles } from "./renewal-cycles"
import { renewalTalks } from "./renewal-rules"

/** Con quién conversar hoy sobre su renovación, antes de que venza (bloque de la pantalla Hoy). */
export async function getRenewalTalks() {
  const [{ cycles, today }, templates] = await Promise.all([getRenewalCycles(), getTemplates()])
  const text = (key: string) => templates.find((t) => t.key === key)?.text ?? TEMPLATES.find((t) => t.key === key)?.text ?? ""
  return renewalTalks(cycles, today).map(({ c, step }) => {
    const phone = normalizePhone(c.phone)
    const message = fillMessage(text(step === "TEN" ? "RENEWAL_TEN" : "RENEWAL_MID"), { nombre: c.name.split(" ")[0], plan: c.plan, fecha: formatYmdLong(c.end).toLowerCase(), monto: `${c.currency === "USD" ? "US$" : "S/"} ${c.amount}` })
    return { id: c.id, step, clientId: c.clientId, name: c.name, trainer: c.trainer, plan: c.plan, end: c.end, daysLeft: -c.daysSinceEnd, track: c.track, mid: c.mid, thinking: c.thinkingOn, waUrl: phone ? whatsappUrl(phone, message) : null }
  })
}
export type RenewalTalk = Awaited<ReturnType<typeof getRenewalTalks>>[number]
