"use client"

import { useState } from "react"
import { cn } from "@/lib/utils"
import PanelLink from "./PanelLink"
import type { BusinessPanelData } from "@/lib/finance/business-panel"

// Cómo va el mes: cuánto hay que juntar, cuánto entró, cuánto falta cobrar (con nombres) y cuánto falta vender.

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre"]
const low = (ym: string) => MONTHS[Number(ym.slice(5, 7)) - 1]
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const S = (n: number) => `${Math.round(n) < 0 ? "−" : ""}S/\u00a0${Math.abs(Math.round(n)).toLocaleString("en-US")}`
const dm = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`
const sum = (xs: { amount: number }[]) => xs.reduce((s, x) => s + x.amount, 0)
const students = (n: number) => `${n} ${n === 1 ? "alumno" : "alumnos"}`
const BLUE = "#257de0", LIGHT = "#a9cdf5"

type Item = { clientId: string; name: string; amount: number; date: string | null; promised?: boolean; late?: boolean }

function Group({ icon, title, list, tone, open, when }: { icon: string; title: string; list: Item[]; tone?: string; open?: boolean; when: (i: Item) => string }) {
  if (!list.length) return null
  return (
    <details open={open} className="border-t border-gray-200 py-1">
      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-[15px]">
        <span className="text-gray-900"><span aria-hidden>{icon}</span> {title} <span className="text-gray-600">({list.length})</span></span>
        <b className={cn("whitespace-nowrap tabular-nums", tone ?? "text-gray-900")}>{S(sum(list))}</b>
      </summary>
      <ul className="pb-2 pl-6">
        {list.map((i, k) => (
          <li key={`${i.clientId}-${k}`} className="flex justify-between gap-3 py-1 text-sm">
            <span className="min-w-0 text-gray-800"><PanelLink href={`/coaching/clients/${i.clientId}`} className="hover:underline">{i.name}</PanelLink> <span className="text-gray-600">· {when(i)}</span></span>
            <span className="whitespace-nowrap tabular-nums text-gray-900">{S(i.amount)}</span>
          </li>
        ))}
      </ul>
    </details>
  )
}

export default function MonthStatus({ data }: { data: BusinessPanelData }) {
  const { today, month, projection: P } = data
  const [sel, setSel] = useState(month)
  const m = data.status.find((s) => s.month === sel)!
  const now = m.month === month
  const inc = m.income.renewals + m.income.newSales + m.income.other
  const left = Math.max(0, m.goal - inc)
  const collect = sum(m.toCollect) + sum(m.balances)
  const likely = m.toCollect.reduce((s, r) => s + r.expected, 0) + sum(m.balances)
  const sellBest = Math.max(0, left - collect), sellLikely = Math.max(0, left - likely)
  const days = new Date(Date.UTC(Number(sel.slice(0, 4)), Number(sel.slice(5, 7)), 0)).getUTCDate()
  const day = Number(today.slice(8, 10)), daysLeft = days - day + 1
  const should = (m.goal * day) / days
  const due = [...m.paid, ...m.toCollect, ...m.moved, ...m.lost]
  // Con lo atrasado: todo lo que sigue sin pagar menos lo que hay en la cuenta
  const owed: [string, number, string?][] = [[`Pagos de ${low(sel)} sin pagar`, P.owedNow - P.arrears], ...data.arrearsByMonth.map((a): [string, number, string] => [`Atrasado de ${low(a.month)}`, a.pen, "+"]), ["Hay en la cuenta", P.cash ?? 0, "−"]]
  const all = Math.max(0, P.owedNow - (P.cash ?? 0))
  const pct = (n: number) => `${Math.min(100, (n / Math.max(1, m.goal)) * 100)}%`
  const sell = (n: number) => (n > 0 ? <>{S(n)} <span className="font-normal">(unos {students(Math.ceil(n / Math.max(1, P.ticket)))} nuevos)</span></> : "nada, alcanza")

  return (
    <section id="mes" className="scroll-mt-20 rounded-xl border border-gray-200 bg-white p-4 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-gray-900">¿Cómo va {low(sel)}?</h2>
        <div role="group" aria-label="Mes" className="flex gap-1.5">
          {data.status.map((s) => <button key={s.month} type="button" aria-pressed={s.month === sel} onClick={() => setSel(s.month)} className={cn("min-h-10 rounded-lg border px-3 text-sm font-medium", s.month === sel ? "border-[#0f1f3d] bg-[#0f1f3d] text-white" : "border-gray-300 text-gray-700 hover:bg-gray-50")}>{cap(low(s.month))}</button>)}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        {([["Pagos del mes", m.goal, ""], [now ? "Ya entró" : "Entró", inc, ""], ["Diferencia", left, left > 0 ? "text-red-700" : ""]] as const).map(([l, v, c]) => (
          <div key={l}><p className="text-sm text-gray-600">{l}</p><p className={cn("whitespace-nowrap text-lg font-bold text-gray-900 md:text-3xl", c)}>{S(v)}</p></div>
        ))}
      </div>
      <div className="mt-3 flex h-5 overflow-hidden rounded bg-gray-100" role="img" aria-label={`Entró ${S(inc)} de ${S(m.goal)}; por cobrar ${S(collect)}`}>
        <i style={{ width: pct(inc), background: BLUE }} title={`Ya entró ${S(inc)}`} />
        <i style={{ width: pct(collect), background: LIGHT }} className="border-l-2 border-white" title={`Por cobrar ${S(collect)}`} />
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-4 text-sm text-gray-700">
        <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm" style={{ background: BLUE }} />Ya entró</span>
        <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm" style={{ background: LIGHT }} />Por cobrar a alumnos</span>
        <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm border border-gray-300 bg-gray-100" />Falta vender</span>
      </div>
      {now && left > 0 && (
        <p className="mt-3 text-[15px] text-gray-800">
          Al día {day} deberían haber entrado unos {S(should)}: van <b>{S(Math.abs(inc - should))} {inc < should ? "por debajo" : "por encima"}</b>. Para llegar tienen que entrar <b>{S(left / daysLeft)} {daysLeft > 1 && " por día"}</b> {daysLeft === 1 ? "hoy, último día del mes" : `en los ${daysLeft} días que quedan`}.
        </p>
      )}

      {now && <div className="mt-5 rounded-xl bg-[#0f1f3d] p-4 text-white">
        <h3 className="font-semibold">Contando lo atrasado, para no deber nada</h3>
        <div className="mt-2 text-[15px]">
          {owed.map(([l, v, sign]) => <p key={l} className="flex justify-between gap-3 py-1">{l}<span className="whitespace-nowrap tabular-nums">{sign && `${sign} `}{S(v)}</span></p>)}
          <p className="mt-1 flex justify-between gap-3 border-t border-white/30 pt-2 text-lg font-bold">Tiene que entrar<span className="whitespace-nowrap tabular-nums">{S(all)}</span></p>
          <p className="flex justify-between gap-3 py-1">Por cobrar a alumnos, si pagan todos<span className="whitespace-nowrap tabular-nums">− {S(collect)}</span></p>
          <p className="flex justify-between gap-3 border-t border-white/30 pt-2 text-lg font-bold">Falta vender<span className="whitespace-nowrap tabular-nums">{S(Math.max(0, all - collect))}</span></p>
        </div>
        <p className="mt-2 text-sm text-white/80">Sale de lo que está “Pendiente” en Obligaciones y de la cuenta{data.cash ? ` al ${dm(data.cash.date)}` : ""}. Si algo ya se pagó, <Link href="/finances/obligaciones" className="underline">márcalo aquí</Link>.</p>
      </div>}

      <div className="mt-5 grid gap-6 md:grid-cols-2">
        <div>
          <h3 className="font-semibold text-gray-900">Renovaciones: {now ? "debían" : "deben"} entrar {S(sum(due))}</h3>
          <p className="mb-2 text-sm text-gray-600">{students(due.length)} con plan que vence en {low(sel)}{now ? "" : " o que prometieron pagar ese mes"}. Toca cada línea para ver los nombres.</p>
          <Group icon="✅" title="Ya renovaron" list={m.paid} when={(i) => `pagó ${dm(i.date!)}`} />
          <Group icon="⏳" title="Faltan" open list={m.toCollect} tone="text-red-700" when={(i) => (i.promised ? `prometió ${dm(i.date!)}` : `${i.late ? "venció" : "vence"} ${dm(i.date!)}`)} />
          <Group icon="📅" title="Pagan otro mes" list={m.moved} when={(i) => `prometió ${dm(i.date!)}`} />
          <Group icon="❌" title="No renuevan" list={m.lost} when={(i) => `terminó ${dm(i.date!)}`} />
          <Group icon="💳" title="Además, saldos por cobrar" open list={m.balances} tone="text-red-700" when={(i) => (i.date ? `${i.date < today ? "venció" : "vence"} ${dm(i.date)}` : "sin fecha")} />
        </div>
        <div className="space-y-4">
          {now && (
            <div>
              <h3 className="mb-1 font-semibold text-gray-900">De dónde salió lo que entró</h3>
              {([[`Renovaciones de ${low(sel)}`, m.income.renewals - m.otherRenewals], ["Renovaciones de otros meses y saldos", m.otherRenewals], ["Alumnos nuevos", m.income.newSales], ["Pases, productos y otros", m.income.other]] as const).map(([l, v]) => (
                <p key={l} className="flex justify-between gap-3 border-t border-gray-200 py-2 text-[15px] text-gray-800">{l}<b className="whitespace-nowrap tabular-nums text-gray-900">{S(v)}</b></p>
              ))}
            </div>
          )}
          {now && data.used.current + data.used.previous > 0 && (
            <div>
              <h3 className="mb-1 font-semibold text-gray-900">Qué obligaciones se pagaron en {low(sel)}</h3>
              {([[`De ${low(sel)}`, data.used.current], ["Atrasadas de meses anteriores", data.used.previous]] as const).map(([l, v]) => (
                <p key={l} className="flex justify-between gap-3 border-t border-gray-200 py-2 text-[15px] text-gray-800">{l}<b className="whitespace-nowrap tabular-nums text-gray-900">{S(v)}</b></p>
              ))}
            </div>
          )}
          {!now && <p className="rounded-xl bg-gray-50 p-4 text-[15px] text-gray-800">Lo más probable es cobrar <b>{S(likely)}</b> de los {S(collect)}. Cuánto hay que vender en {low(sel)} está en <a href="#meta" className="font-medium underline">la meta</a>, más abajo: suma el colchón y la parte de la deuda.</p>}
          {now && <div className="rounded-xl bg-gray-50 p-4">
            <h3 className="font-semibold text-gray-900">Solo para igualar los pagos de {low(sel)}</h3>
            <p className="mt-2 text-[15px] text-gray-800">Si pagan todos los que faltan ({S(collect)}), hay que vender <b>{sell(sellBest)}</b>.</p>
            <p className="mt-1.5 text-[15px] text-gray-800">Si paga lo más probable ({S(likely)}), hay que vender <b>{sell(sellLikely)}</b>.</p>
          </div>}
        </div>
      </div>
      <p className="mt-4 text-sm text-gray-600">{now ? "La diferencia compara lo que entró con los pagos del mes. Como parte de lo que entró se usó en pagos atrasados, para saber cuánto falta de verdad mira el cuadro azul." : "La lista cambia sola cuando alguien paga o avisa que renueva después."}</p>
    </section>
  )
}
