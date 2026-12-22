"use client"

import { useState } from "react"
import { cn } from "@/lib/utils"
import PanelLink from "./PanelLink"
import type { BusinessPanelData } from "@/lib/finance/business-panel"

// Avance del mes: obligaciones contra ingresos, deuda neta de caja y su proyección al cierre, y detalle de renovaciones.

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre"]
const low = (ym: string) => MONTHS[Number(ym.slice(5, 7)) - 1]
const full = (ym: string) => `${low(ym)} ${ym.slice(0, 4)}`
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const S = (n: number) => `${Math.round(n) < 0 ? "−" : ""}S/\u00a0${Math.abs(Math.round(n)).toLocaleString("en-US")}`
const dm = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`
const sum = (xs: { amount: number }[]) => xs.reduce((s, x) => s + x.amount, 0)
const students = (n: number) => `${n} ${n === 1 ? "alumno" : "alumnos"}`
const BLUE = "#257de0", LIGHT = "#a9cdf5"

type Item = { clientId: string; name: string; amount: number; date: string | null; promised?: boolean; late?: boolean }

function Group({ title, list, tone, open, when }: { title: string; list: Item[]; tone?: string; open?: boolean; when: (i: Item) => string }) {
  if (!list.length) return null
  return (
    <details open={open} className="border-t border-gray-200 py-1">
      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-[15px]">
        <span className="text-gray-900">{title} <span className="text-gray-600">({list.length})</span></span>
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

function Line({ label, hint, value, sign, total }: { label: string; hint?: string; value: number; sign?: string; total?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-3 py-1.5 text-[15px]", total ? "mt-1 border-t-2 border-gray-900 pt-2 font-bold text-gray-900" : "text-gray-800")}>
      <span>{label}{hint && <span className="block text-xs font-normal text-gray-600">{hint}</span>}</span>
      <span className="whitespace-nowrap tabular-nums text-gray-900">{sign && `${sign} `}{S(value)}</span>
    </div>
  )
}

export default function MonthStatus({ data, closeDebt }: { data: BusinessPanelData; closeDebt: number }) {
  const { today, month, projection: P } = data
  const [sel, setSel] = useState(month)
  const m = data.status.find((s) => s.month === sel)!
  const now = m.month === month
  const inc = m.income.renewals + m.income.newSales + m.income.other
  const left = Math.max(0, m.goal - inc)
  const renewals = sum(m.toCollect), balances = sum(m.balances), collect = renewals + balances
  const expected = m.toCollect.reduce((s, r) => s + r.expected, 0)
  const days = new Date(Date.UTC(Number(sel.slice(0, 4)), Number(sel.slice(5, 7)), 0)).getUTCDate()
  const day = Number(today.slice(8, 10))
  const should = (m.goal * day) / days
  const due = [...m.paid, ...m.toCollect, ...m.moved, ...m.lost]
  const pct = (n: number) => `${Math.min(100, (n / Math.max(1, m.goal)) * 100)}%`
  // Deuda neta de caja y su proyección al cierre
  const net = Math.max(0, P.owedNow - (P.cash ?? 0))
  const other = (P.otherAvg * (days - day)) / days
  const newSales = net - closeDebt - expected - balances - other
  const best = Math.max(0, closeDebt - (renewals - expected))

  return (
    <section id="mes" className="scroll-mt-20 rounded-xl border border-gray-200 bg-white p-4 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-gray-900">Avance del mes: {full(sel)}</h2>
        <div role="group" aria-label="Mes" className="flex gap-1.5">
          {data.status.map((s) => <button key={s.month} type="button" aria-pressed={s.month === sel} onClick={() => setSel(s.month)} className={cn("min-h-10 rounded-lg border px-3 text-sm font-medium", s.month === sel ? "border-[#0f1f3d] bg-[#0f1f3d] text-white" : "border-gray-300 text-gray-700 hover:bg-gray-50")}>{cap(low(s.month))}</button>)}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        {([["Obligaciones", m.goal, ""], ["Ingresos", inc, ""], ["Por cubrir", left, left > 0 ? "text-red-700" : ""]] as const).map(([l, v, c]) => (
          <div key={l}><p className="text-sm text-gray-600">{l}</p><p className={cn("whitespace-nowrap text-lg font-bold text-gray-900 md:text-3xl", c)}>{S(v)}</p></div>
        ))}
      </div>
      <div className="mt-3 flex h-5 overflow-hidden rounded bg-gray-100" role="img" aria-label={`Ingresos ${S(inc)} de ${S(m.goal)}; por cobrar a alumnos ${S(collect)}`}>
        <i style={{ width: pct(inc), background: BLUE }} title={`Ingresos ${S(inc)}`} />
        <i style={{ width: pct(collect), background: LIGHT }} className="border-l-2 border-white" title={`Por cobrar ${S(collect)}`} />
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-4 text-sm text-gray-700">
        <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm" style={{ background: BLUE }} />Ingresos: {Math.round((inc / Math.max(1, m.goal)) * 100)} %</span>
        <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm" style={{ background: LIGHT }} />Por cobrar a alumnos: {S(collect)}</span>
        <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm border border-gray-300 bg-gray-100" />Sin fuente identificada: {S(Math.max(0, left - collect))}</span>
      </div>
      {now && left > 0 && (
        <p className="mt-3 text-[15px] text-gray-800">
          Avance esperado al día {day} de {days}: {S(should)}. Ingresos reales: {S(inc)}, <b>{S(Math.abs(inc - should))} por {inc < should ? "debajo" : "encima"}</b> del ritmo requerido.
        </p>
      )}

      {now && (
        <div className="mt-5 grid gap-6 rounded-xl bg-gray-50 p-4 md:grid-cols-2">
          <div>
            <h3 className="mb-1 font-semibold text-gray-900">Deuda neta de caja al {dm(today)}</h3>
            <Line label={`Obligaciones pendientes de ${low(sel)}`} value={P.owedNow - P.arrears} />
            {data.arrearsByMonth.map((a) => <Line key={a.month} sign="+" label={`Pendientes de ${full(a.month)}`} value={a.pen} />)}
            <Line sign="−" label={`Saldo en cuenta${data.cash ? ` al ${dm(data.cash.date)}` : " (sin dato)"}`} value={P.cash ?? 0} />
            <Line total label="Deuda neta de caja" value={net} />
          </div>
          <div>
            <h3 className="mb-1 font-semibold text-gray-900">Proyección al cierre de {low(sel)}</h3>
            <Line label="Deuda neta de caja" value={net} />
            <Line sign="−" label="Renovaciones esperadas" hint={`${m.toCollect.length} por ${S(renewals)}, ajustadas por probabilidad de renovación`} value={expected} />
            <Line sign="−" label="Saldos por cobrar" hint={m.balances.map((b) => b.name).join(", ")} value={balances} />
            <Line sign="−" label="Otros ingresos" hint={`Promedio de ${S(P.otherAvg)} al mes, por los ${days - day} días restantes`} value={other} />
            {newSales > 1 && <Line sign="−" label="Ventas nuevas esperadas" hint="Promedio de 3 meses, por los días restantes" value={newSales} />}
            <Line total label="Deuda proyectada al cierre" value={closeDebt} />
            <p className="mt-2 text-sm text-gray-700">Rango: {S(best)} si renuevan todos los pendientes; {S(net)} si no ingresa ningún cobro adicional.{newSales <= 1 && " No se consideran ventas nuevas en lo que resta del mes."}</p>
          </div>
        </div>
      )}

      <div className="mt-5 grid gap-6 md:grid-cols-2">
        <div>
          <h3 className="font-semibold text-gray-900">Renovaciones previstas: {S(sum(due))}</h3>
          <p className="mb-2 text-sm text-gray-600">{students(due.length)} con vencimiento {now ? "" : "o compromiso de pago "}en {full(sel)}. Cada línea se despliega con el detalle.</p>
          <Group title="Cobradas" list={m.paid} when={(i) => `pagó ${dm(i.date!)}`} />
          <Group title="Pendientes" open list={m.toCollect} tone="text-red-700" when={(i) => (i.promised ? `compromiso ${dm(i.date!)}` : `${i.late ? "venció" : "vence"} ${dm(i.date!)}`)} />
          <Group title="Reprogramadas a otro mes" list={m.moved} when={(i) => `compromiso ${dm(i.date!)}`} />
          <Group title="No renovadas" list={m.lost} when={(i) => `venció ${dm(i.date!)}`} />
          <Group title="Saldos por cobrar (adicionales)" open list={m.balances} tone="text-red-700" when={(i) => (i.date ? `${i.date < today ? "venció" : "vence"} ${dm(i.date)}` : "sin fecha")} />
        </div>
        <div className="space-y-5">
          {now ? (
            <>
              <div>
                <h3 className="mb-1 font-semibold text-gray-900">Origen de los ingresos</h3>
                <Line label={`Renovaciones con vencimiento en ${low(sel)}`} value={m.income.renewals - m.otherRenewals} />
                <Line label="Renovaciones de otros meses y saldos" value={m.otherRenewals} />
                <Line label="Ventas nuevas" value={m.income.newSales} />
                <Line label="Pases, productos y otros" value={m.income.other} />
                <Line total label="Ingresos a la fecha" value={inc} />
              </div>
              {data.used.current + data.used.previous > 0 && (
                <div>
                  <h3 className="mb-1 font-semibold text-gray-900">Obligaciones pagadas en {low(sel)}</h3>
                  <Line label={`Correspondientes a ${low(sel)}`} value={data.used.current} />
                  <Line label="Correspondientes a meses anteriores" value={data.used.previous} />
                  <Line total label="Total pagado" value={data.used.current + data.used.previous} />
                </div>
              )}
              <PanelLink hide href="/finances/obligaciones" className="inline-block text-sm font-medium text-gray-900 underline">Actualizar pagos en Obligaciones</PanelLink>
            </>
          ) : (
            <div className="rounded-xl bg-gray-50 p-4">
              <Line label="Renovaciones pendientes" value={renewals} />
              <Line total label="Cobro esperado" hint="Ajustado por probabilidad de renovación" value={expected + balances} />
              <p className="mt-2 text-sm text-gray-700">La venta nueva necesaria para {low(sel)} se detalla en <a href="#meta" className="font-medium underline">Meta de ventas nuevas</a>.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
