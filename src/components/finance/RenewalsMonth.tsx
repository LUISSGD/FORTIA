"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { cn } from "@/lib/utils"
import { trainerStyle } from "@/lib/trainers"
import { Btn, Field, Input, Modal, api } from "@/components/coaching/kit"
import AddPaymentDialog from "@/components/clients/AddPaymentDialog"
import { monthRenewals, NO_RENEW_REASONS, PROMISE_RATE, type MonthGroup, type MonthRow, type RenewalCycle, type RenewalOdds } from "@/lib/finance/renewal-rules"

// Renovaciones del mes: se le pregunta a cada alumno si renueva y se anota. La proyección se arma sola con esas respuestas.

const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Setiembre", "Octubre", "Noviembre", "Diciembre"]
const monthName = (ym: string) => MONTHS[Number(ym.slice(5, 7)) - 1]
const addMonth = (ym: string, n: number) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1)).toISOString().slice(0, 7)
const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
const S = (n: number) => `S/ ${Math.round(n).toLocaleString("es-PE")}`
const money = (n: number, c: string) => `${c === "USD" ? "US$" : "S/"} ${n.toLocaleString("es-PE", { maximumFractionDigits: 2 })}`
const dm = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`
const days = (n: number) => `${n} ${n === 1 ? "día" : "días"}`

const GROUP: Record<MonthGroup, { title: string; hint: string; tone: string; bar: string }> = {
  open: { title: "Falta su respuesta", hint: "Pregúntales y anota qué dijeron. Primero los que ya vencieron: cada día que pasa es menos probable que renueven.", tone: "text-amber-700", bar: "bg-amber-400" },
  later: { title: "Renuevan después", hint: "Dijeron que sí y dieron una fecha. Si no pagan ese día, vuelven arriba.", tone: "text-violet-700", bar: "bg-violet-500" },
  no: { title: "No renuevan", hint: "Lo dijeron, están en stand-by o pasaron 30 días sin renovar.", tone: "text-gray-700", bar: "bg-gray-300" },
  renewed: { title: "Ya renovaron", hint: "", tone: "text-emerald-700", bar: "bg-emerald-600" },
}

type Plan = React.ComponentProps<typeof AddPaymentDialog>["plans"]

export default function RenewalsMonth({ cycles, today, odds, goal, plans, messages, trainers }: {
  cycles: RenewalCycle[]; today: string; odds: RenewalOdds; goal: number; plans: Plan; messages: Record<string, { url: string; step: string }>; trainers: string[]
}) {
  const router = useRouter()
  const now = today.slice(0, 7)
  const [month, setMonth] = useState(now)
  const [trainer, setTrainer] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [later, setLater] = useState<MonthRow | null>(null)
  const [no, setNo] = useState<MonthRow | null>(null)
  const [asking, setAsking] = useState<string | null>(null)
  const last = useMemo(() => cycles.reduce((m, c) => (c.end.slice(0, 7) > m ? c.end.slice(0, 7) : m), now), [cycles, now])
  const all = useMemo(() => monthRenewals(cycles, odds, today, month), [cycles, odds, today, month])
  const m = useMemo(() => (trainer ? monthRenewals(cycles.filter((c) => c.trainer === trainer), odds, today, month) : all), [all, cycles, odds, today, month, trainer])

  const g = Object.fromEntries(m.groups.map((x) => [x.group, x])) as Record<MonthGroup, (typeof m.groups)[number]>
  const away = m.rows.filter((r) => r.elsewhere).length
  const total = m.rows.length, still = g.open.n + g.later.n
  const needed = Math.max(0, Math.ceil((total * goal) / 100) - g.renewed.n)
  const reasons = Object.entries(m.rows.filter((r) => r.group === "no" && r.skipReason).reduce<Record<string, number>>((o, r) => ({ ...o, [r.skipReason!]: (o[r.skipReason!] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1])

  async function save(r: MonthRow, body: object, ok: string) {
    setBusy(r.id)
    try {
      await api("/api/finances/renewals", "POST", { clientId: r.clientId, kind: r.track.kind, key: r.track.key, end: r.end, ...body })
      toast.success(ok)
      setLater(null); setNo(null); setAsking(null)
      router.refresh()
    } catch (e) { toast.error((e as Error).message) } finally { setBusy(null) }
  }

  const when = (r: MonthRow) => (r.daysSinceEnd > 0 ? `Venció hace ${days(r.daysSinceEnd)}` : r.daysSinceEnd === 0 ? "Vence hoy" : `Vence en ${days(-r.daysSinceEnd)}`)
  const card = (r: MonthRow) => {
    const broken = r.group === "open" && r.promise
    return (
      <li key={r.id} className={cn("space-y-2 rounded-xl border border-gray-200 bg-white p-3", busy === r.id && "opacity-50")}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Link href={`/coaching/clients/${r.clientId}?tab=membership`} className="text-sm font-semibold text-gray-900 underline decoration-gray-300 underline-offset-2">{r.name}</Link>
            <p className="text-xs text-gray-600"><span className={trainerStyle(r.trainer).text}>{r.trainer}</span> · {r.plan}</p>
            <p className={cn("text-xs font-medium", r.group === "open" && r.daysSinceEnd > 0 ? "text-red-700" : "text-gray-700")}>{dm(r.end)} · {when(r)}</p>
            {broken && <p className="text-xs font-semibold text-red-700">Dijo que pagaba el {dm(r.promise!)} y no pagó</p>}
            {r.group === "later" && <p className="text-xs font-semibold text-violet-700">Paga el {dm(r.promise!)}{r.elsewhere ? `: se cuenta en ${monthName(r.promise!).toLowerCase()}` : ""}</p>}
            {r.group === "no" && <p className="text-xs text-gray-600">{r.skipReason ? `Motivo: ${r.skipReason.toLowerCase()}` : r.skipped ? "Dijo que no, sin motivo anotado" : r.standby ? "En stand-by" : "Pasaron 30 días"}</p>}
            {r.lastContact && r.group !== "no" && <p className="text-xs text-gray-500">Le escribieron el {dm(r.lastContact)}</p>}
          </div>
          <div className="shrink-0 text-right">
            <p className="text-sm font-bold tabular-nums text-gray-900">{money(r.amount, r.currency)}</p>
            {r.group !== "no" && !r.elsewhere && <p className="text-xs tabular-nums text-gray-600">{r.pct}% probable</p>}
          </div>
        </div>
        {asking === r.id ? (
          <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm">
            <span className="font-medium text-emerald-900">¿Le enviaste el mensaje?</span>
            <span className="flex gap-2"><Btn size="sm" onClick={() => save(r, { action: "sent", step: messages[r.id].step }, "Anotado")}>Sí</Btn><Btn size="sm" variant="outline" onClick={() => setAsking(null)}>No</Btn></span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            {r.group !== "no" && <AddPaymentDialog clientId={r.clientId} clientName={r.name} plans={plans} currentPlanId={r.planId} label="Renovó: registrar pago" />}
            <Btn size="sm" variant="outline" disabled={busy === r.id} onClick={() => setLater(r)}>{r.group === "later" ? "Cambiar fecha" : "Renueva después"}</Btn>
            {r.group !== "no" && <Btn size="sm" variant="outline" disabled={busy === r.id} onClick={() => setNo(r)}>No renueva</Btn>}
            {r.group === "no" && !r.skipReason && <Btn size="sm" variant="outline" onClick={() => setNo(r)}>Anotar motivo</Btn>}
            {r.group !== "no" && messages[r.id] && <a href={messages[r.id].url} target="_blank" rel="noreferrer" onClick={() => setAsking(r.id)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-600">WhatsApp</a>}
            {(r.group === "later" || r.skipped) && <Btn size="sm" variant="ghost" disabled={busy === r.id} onClick={() => save(r, { action: "reset" }, "Vuelve a estar sin respuesta")}>Deshacer</Btn>}
          </div>
        )}
      </li>
    )
  }

  const order = (a: MonthRow, b: MonthRow) => (a.group === "later" ? a.promise!.localeCompare(b.promise!) : a.end.localeCompare(b.end))
  return (
    <div className="mx-auto w-full max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-gray-900">Renovaciones de {monthName(month).toLowerCase()}</h1>
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Mes anterior" disabled={month <= "2026-08"} onClick={() => setMonth(addMonth(month, -1))} className="rounded-lg p-2 hover:bg-gray-100 disabled:opacity-30"><ChevronLeft className="h-4 w-4" /></button>
          {month !== now && <button type="button" onClick={() => setMonth(now)} className="rounded-lg px-2 py-1 text-xs font-medium text-orange-700">Este mes</button>}
          <button type="button" aria-label="Mes siguiente" disabled={month >= last} onClick={() => setMonth(addMonth(month, 1))} className="rounded-lg p-2 hover:bg-gray-100 disabled:opacity-30"><ChevronRight className="h-4 w-4" /></button>
        </div>
      </div>

      <section className="rounded-xl border border-gray-900 bg-white p-4">
        <p className="text-sm font-semibold text-gray-600">{month < now ? "Se cobró por renovaciones" : "Lo más probable que se cobre por renovaciones"}</p>
        <p className="text-3xl font-bold tabular-nums text-gray-900">{S(m.expected)}</p>
        {month >= now && <p className="text-sm text-gray-600">Si renuevan todos los que faltan, serían {S(m.best)}.</p>}
        <div className="mt-3">
          <table className="w-full text-sm">
            <thead><tr className="text-right text-xs text-gray-500 [&>th]:py-1 [&>th]:font-medium"><th className="text-left">Respuesta</th><th>Alumnos</th><th className="hidden sm:table-cell">Pagarían</th><th>Se cuenta</th></tr></thead>
            <tbody className="divide-y divide-gray-100">
              {m.groups.map((x) => (
                <tr key={x.group} className="text-right tabular-nums [&>td]:py-1.5">
                  <td className="text-left"><span className={cn("mr-2 inline-block h-2.5 w-2.5 rounded-full", GROUP[x.group].bar)} />{GROUP[x.group].title}{x.group === "later" && away > 0 && <span className="block pl-[18px] text-xs text-gray-600">{away} {away === 1 ? "paga" : "pagan"} en otro mes</span>}</td>
                  <td>{x.n}</td><td className="hidden text-gray-600 sm:table-cell">{S(x.total)}</td><td className="whitespace-nowrap font-semibold">{S(x.expected)}<span className="block text-xs font-normal text-gray-600 sm:hidden">de {S(x.total)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {still > 0 && (
          <p className="mt-3 text-sm text-gray-700">
            {needed === 0 ? <>La meta de {goal}% ya está cumplida.</> : needed <= still ? <>Para llegar a la meta de {goal}% deben renovar <b>{needed} de los {still} que faltan</b>.</> : <>Aunque renueven los {still} que faltan, este mes no se llega a la meta de {goal}%.</>}{" "}
            De 100 alumnos renuevan {odds.upcoming} si se les cobra antes de vencer, y solo {odds.week2} cuando ya pasó una semana.
          </p>
        )}
        {month > now && <p className="mt-1 text-xs text-gray-600">Aquí están los planes que ya se sabe que vencen en {monthName(month).toLowerCase()}. Los mensuales que renueven antes se sumarán.</p>}
        <details className="mt-2 text-xs text-gray-600"><summary className="cursor-pointer font-medium">Cómo se cuenta</summary>
          <p className="mt-1">Ya renovaron: completo. Renuevan después: {PROMISE_RATE}%, en el mes en que dijeron que pagan. Sin respuesta: según lo que pasó antes, {odds.upcoming}% si aún no vence, {odds.week1}% en la primera semana de vencido, {odds.week2}% en la segunda y {odds.later}% después. No renuevan: nada.</p>
        </details>
      </section>

      <div className="flex flex-wrap gap-1.5" aria-label="Filtrar por entrenador">
        {[null, ...trainers.filter((t) => all.rows.some((r) => r.trainer === t))].map((t) => (
          <button key={t ?? "all"} type="button" aria-pressed={trainer === t} onClick={() => setTrainer(t)} className={cn("rounded-full px-3 py-1.5 text-xs font-medium", trainer === t ? "bg-gray-900 text-white" : "bg-white text-gray-700 ring-1 ring-gray-200")}>{t ?? "Todos"} <span className="tabular-nums">{t ? all.rows.filter((r) => r.trainer === t).length : all.rows.length}</span></button>
        ))}
      </div>

      {total === 0 && <p className="rounded-xl border border-gray-200 bg-white p-6 text-center text-sm text-gray-600">Ningún plan vence en este mes.</p>}
      {(["open", "later", "no"] as const).map((k) => {
        const rows = m.rows.filter((r) => r.group === k).sort(order)
        return rows.length > 0 && (
          <section key={k} className="space-y-2">
            <div>
              <h2 className={cn("font-bold", GROUP[k].tone)}>{GROUP[k].title} · {rows.length}</h2>
              <p className="text-xs text-gray-600">{GROUP[k].hint}{k === "no" && reasons.length > 0 && ` Motivos: ${reasons.map(([r, n]) => `${r.toLowerCase()} (${n})`).join(", ")}.`}</p>
            </div>
            <ul className="grid gap-2 md:grid-cols-2">{rows.map(card)}</ul>
          </section>
        )
      })}
      {g.renewed.n > 0 && (
        <section className="space-y-2">
          <h2 className={cn("font-bold", GROUP.renewed.tone)}>{GROUP.renewed.title} · {g.renewed.n}</h2>
          <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
            {m.rows.filter((r) => r.group === "renewed").map((r) => (
              <li key={r.id} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
                <div className="min-w-0"><Link href={`/coaching/clients/${r.clientId}?tab=membership`} className="font-medium text-gray-900 underline decoration-gray-300 underline-offset-2">{r.name}</Link><p className="text-xs text-gray-600">Vencía el {dm(r.end)}, pagó el {dm(r.next!.paidOn)}</p></div>
                <span className="shrink-0 font-semibold tabular-nums">{money(r.next!.amount, r.next!.currency)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {later && <LaterModal row={later} today={today} busy={!!busy} onClose={() => setLater(null)} onSave={(date) => save(later, { action: "later", date }, `Anotado: paga el ${dm(date)}`)} />}
      {no && (
        <Modal open onClose={() => setNo(null)} title={`¿Por qué no renueva ${no.name}?`}>
          <p className="mb-3 text-sm text-gray-600">El motivo sirve para saber qué mejorar. Si después cambia de opinión, puedes deshacerlo.</p>
          <div className="flex flex-wrap gap-2">{NO_RENEW_REASONS.map((reason) => <Btn key={reason} variant="outline" disabled={!!busy} onClick={() => save(no, { action: "no", reason }, "Anotado: no renueva")}>{reason}</Btn>)}</div>
        </Modal>
      )}
    </div>
  )
}

function LaterModal({ row, today, busy, onClose, onSave }: { row: MonthRow; today: string; busy: boolean; onClose: () => void; onSave: (date: string) => void }) {
  const [date, setDate] = useState(row.promise && row.promise >= today ? row.promise : "")
  const endOfMonth = addDays(`${addMonth(today.slice(0, 7), 1)}-01`, -1)
  return (
    <Modal open onClose={onClose} title={`¿Cuándo renueva ${row.name}?`}>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {[["Mañana", addDays(today, 1)], ["En 3 días", addDays(today, 3)], ["En una semana", addDays(today, 7)], ["Fin de mes", endOfMonth]].map(([l, d]) => <Btn key={l} size="sm" variant={date === d ? "primary" : "outline"} onClick={() => setDate(d)}>{l}</Btn>)}
        </div>
        <Field label="O elige la fecha en que pagará"><Input type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <div className="flex justify-end gap-2"><Btn variant="outline" onClick={onClose}>Cancelar</Btn><Btn disabled={!date || date < today || busy} onClick={() => onSave(date)}>Guardar</Btn></div>
      </div>
    </Modal>
  )
}
