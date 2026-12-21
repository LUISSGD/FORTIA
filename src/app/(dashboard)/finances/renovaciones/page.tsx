import Link from "next/link"
import { prisma } from "@/lib/prisma"
import { cn, whatsappUrl } from "@/lib/utils"
import { normalizePhone } from "@/lib/phone"
import { formatYmdLong } from "@/lib/coaching/dates"
import { getRenewalCycles } from "@/lib/finance/renewal-cycles"
import { renewalOdds } from "@/lib/finance/renewal-rules"
import { fillMessage, templateKey } from "@/lib/finance/collection-rules"
import { getTemplates } from "@/lib/finance/collections"
import { getSalesGoals } from "@/lib/finance/sales-goals"
import { TRAINERS, UNASSIGNED_TRAINER } from "@/lib/trainers"
import RenewalsBoard from "@/components/finance/RenewalsBoard"
import RenewalsMonth from "@/components/finance/RenewalsMonth"

export const dynamic = "force-dynamic"

// Renovaciones. "Del mes": quién vence, qué respondió y cuánto se va a cobrar de verdad. "Análisis": historial y demora.
export default async function RenovacionesPage({ searchParams }: PageProps<"/finances/renovaciones">) {
  const analysis = (await searchParams).ver === "analisis"
  const [{ cycles, today, rate }, plans, templates, goals] = await Promise.all([
    getRenewalCycles(),
    prisma.membershipPlan.findMany({ where: { isActive: true } }),
    getTemplates(),
    getSalesGoals(),
  ])
  const trainers = [...TRAINERS.map((t) => t.name as string), UNASSIGNED_TRAINER.name]
  // Mensaje de WhatsApp listo para quien sigue abierto (los mismos textos de Cobranza)
  const text = new Map(templates.map((t) => [t.key, t.text]))
  const messages: Record<string, { url: string; step: "PRE" | "DUE" | "LATE" }> = {}
  for (const c of cycles) {
    const phone = normalizePhone(c.phone)
    if (!phone || c.next) continue
    const step = c.track.kind === "PT" ? (c.daysSinceEnd >= 7 ? "LATE" : c.daysSinceEnd > 0 ? "DUE" : "PRE") : c.daysSinceEnd > 0 ? "LATE" : c.daysSinceEnd === 0 ? "DUE" : "PRE"
    const body = fillMessage(text.get(templateKey(c.track.kind, step)) ?? "", { nombre: c.name.split(" ")[0], plan: c.plan, fecha: formatYmdLong(c.end).toLowerCase(), monto: `${c.currency === "USD" ? "US$" : "S/"} ${c.amount}`, clases: "tus últimas clases" })
    messages[c.id] = { url: whatsappUrl(phone, body), step }
  }
  return (
    <main className="flex-1 space-y-4 p-3 pb-24 md:p-6">
      <nav className="mx-auto grid w-full max-w-5xl grid-cols-2 rounded-lg bg-gray-100 p-1 text-sm">
        {[["Del mes", "/finances/renovaciones", !analysis], ["Análisis", "/finances/renovaciones?ver=analisis", analysis]].map(([label, href, on]) => (
          <Link key={String(href)} href={String(href)} aria-current={on ? "page" : undefined} className={cn("rounded-md py-1.5 text-center", on ? "bg-white font-semibold text-gray-900 shadow-sm" : "text-gray-600")}>{label}</Link>
        ))}
      </nav>
      {analysis
        ? <RenewalsBoard cycles={cycles} today={today} rate={rate} trainers={trainers} />
        : <RenewalsMonth cycles={cycles} today={today} odds={renewalOdds(cycles, today)} goal={goals.retention} plans={plans} messages={messages} trainers={trainers} />}
    </main>
  )
}
