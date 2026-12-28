"use client"

import { Fragment, useMemo, useState } from "react"
import { ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"
import { buildCashFlow, type CashFlowInput, type FlowGroup } from "@/lib/finance/cash-flow"

// Flujo de caja del Panel del negocio: todos los conceptos, mes a mes, para la meta de altas y renovación que se elija.

const N = (n: number) => (Math.round(n) === 0 ? "–" : `${Math.round(n) < 0 ? "−" : ""}${Math.abs(Math.round(n)).toLocaleString("en-US")}`)
const total = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Set", "Oct", "Nov", "Dic"]
const short = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(2, 4)}`
const cellCls = "px-1.5 py-1.5 text-right tabular-nums whitespace-nowrap"
const sticky = "sticky left-0 z-10 px-2 py-1.5 text-left"

function Line({ label, cells, sum, tone, bad }: { label: string; cells: number[]; sum: number | null; tone?: "total" | "sub"; bad?: boolean }) {
  const bg = tone === "total" ? "bg-gray-100" : "bg-white"
  return (
    <tr className={cn("border-b border-gray-200", bg, tone === "total" && "font-bold")}>
      <th scope="row" className={cn(sticky, bg, tone === "total" ? "font-bold text-gray-900" : "pl-7 font-normal text-gray-700")}>{label}</th>
      {[...cells, ...(sum === null ? [null] : [sum])].map((v, k) => <td key={k} className={cn(cellCls, v !== null && (bad || Math.round(v) < 0) && Math.round(v) !== 0 ? "text-red-700" : "text-gray-900", k === cells.length && "font-semibold")}>{v === null ? "" : N(v)}</td>)}
    </tr>
  )
}
function Section({ children, span }: { children: string; span: number }) {
  return <tr className="bg-[#0f1f3d] text-white"><th scope="colgroup" className="sticky left-0 z-10 bg-[#0f1f3d] px-2 py-1.5 text-left font-semibold">{children}</th><td colSpan={span} /></tr>
}

export default function CashFlowBlock({ flow, rates, joins, defaultRate, defaultJoins, paceFor }: {
  flow: CashFlowInput
  rates: { value: number; label: string }[]
  joins: { value: number; label: string }[]
  defaultRate: number
  defaultJoins: number
  paceFor: (joins: number) => number
}) {
  const [rate, setRate] = useState(defaultRate)
  const [n, setN] = useState(defaultJoins)
  const [open, setOpen] = useState<string[]>([])
  const f = useMemo(() => buildCashFlow(flow, rate / 100, paceFor(n)), [flow, rate, n]) // eslint-disable-line react-hooks/exhaustive-deps
  const groups = [...f.income, ...f.bills, f.paid].map((g) => g.label)
  const all = groups.every((g) => open.includes(g))
  const span = f.months.length + 1
  const paidIn = f.months.find((_, k) => Math.round(f.netDebt[k]) === 0)

  const renderGroup = (g: FlowGroup) => {
    const on = open.includes(g.label)
    return (
      <Fragment key={g.label}>
        <tr className="border-b border-gray-200 bg-white">
          <th scope="row" className={cn(sticky, "bg-white p-0 font-medium text-gray-900")}>
            <button type="button" aria-expanded={on} onClick={() => setOpen(on ? open.filter((x) => x !== g.label) : [...open, g.label])} className="flex min-h-10 w-full items-center gap-1 text-left hover:underline">
              <ChevronDown aria-hidden className={cn("size-4 shrink-0 transition-transform", !on && "-rotate-90")} />{g.label}
            </button>
          </th>
          {[...g.cells, total(g.cells)].map((v, k) => <td key={k} className={cn(cellCls, "font-medium text-gray-900")}>{N(v)}</td>)}
        </tr>
        {on && g.rows.map((r) => <Line key={r.label} label={r.label} cells={r.cells} sum={total(r.cells)} />)}
      </Fragment>
    )
  }
  const pills = (label: string, value: number, set: (v: number) => void, options: { value: number; label: string }[]) => (
    <div>
      <p className="mb-1.5 text-sm font-medium text-gray-800">{label}</p>
      <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
        {options.map((o) => <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => set(o.value)}
          className={cn("min-h-10 rounded-lg border px-3 text-sm font-medium", o.value === value ? "border-[#0f1f3d] bg-[#0f1f3d] text-white" : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50")}>{o.label}</button>)}
      </div>
    </div>
  )

  return (
    <>
      <div className="grid gap-3 md:grid-cols-2">
        {pills("Altas por mes", n, setN, joins)}
        {pills("Tasa de renovación", rate, setRate, rates)}
      </div>
      <p className="mt-4 text-[15px] text-gray-900" aria-live="polite">
        {paidIn ? <>La deuda se salda en <b>{short(paidIn)}</b> y el período cierra con <b>S/ {N(f.closing.at(-1)!)}</b> en caja.</> : <>La deuda no se salda en este período: quedaría en <b className="text-red-700">S/ {N(f.netDebt.at(-1)!)}</b>.</>}
      </p>
      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="text-sm text-gray-600">Montos en soles</p>
        <button type="button" onClick={() => setOpen(all ? [] : groups)} className="min-h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-800 hover:bg-gray-50">{all ? "Ocultar detalle" : "Ver todos los conceptos"}</button>
      </div>
      <div className="mt-2 overflow-x-auto" tabIndex={0} role="region" aria-label="Flujo de caja por concepto">
        <table className="w-full border-collapse text-sm" style={{ minWidth: 150 + (f.months.length + 1) * 62 }}>
          <thead><tr className="border-b-2 border-gray-900 text-gray-900">
            <th scope="col" className={cn(sticky, "w-36 min-w-36 bg-white font-bold md:w-48 md:min-w-48")}>Concepto</th>
            {f.months.map((m, k) => <th key={m} scope="col" className={cn(cellCls, "font-bold")}>{short(m)}{k === 0 && "*"}{flow.estimated.includes(m) && <sup className="font-normal">e</sup>}</th>)}
            <th scope="col" className={cn(cellCls, "font-bold")}>Total</th>
          </tr></thead>
          <tbody>
            <Line label="Caja al inicio" cells={f.opening} sum={f.opening[0]} tone="total" />
            <Section span={span}>Ingresos</Section>
            {f.income.map(renderGroup)}
            <Line label="Total de ingresos" cells={f.incomeTotal} sum={total(f.incomeTotal)} tone="total" />
            <Section span={span}>Obligaciones</Section>
            {f.bills.map(renderGroup)}
            <Line label="Total de obligaciones" cells={f.billsTotal} sum={total(f.billsTotal)} tone="total" />
            <Line label="Flujo del mes" cells={f.result} sum={total(f.result)} tone="total" />
            <Section span={span}>Deuda</Section>
            {renderGroup(f.paid)}
            <Line label="Caja al cierre" cells={f.closing} sum={f.closing.at(-1)!} tone="total" />
            <Line label="Saldos pendientes al cierre" cells={f.pending} sum={f.pending.at(-1)!} tone="total" />
            <Line label="Deuda neta (saldos menos caja)" cells={f.netDebt} sum={f.netDebt.at(-1)!} tone="total" />
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm text-gray-600">* {short(f.months[0])}: solo lo que falta cobrar y pagar hasta fin de mes, a la tasa de renovación actual; sus obligaciones pendientes están en “Pago de saldos pendientes”. Los saldos se pagan en este orden: equipo, tributos, servicios, alquiler, detracciones, edificio y el resto. Es una propuesta que requiere acuerdo con cada acreedor. Una caja en rojo indica que falta financiamiento.{flow.estimated.length > 0 && <><br /><sup>e</sup> Estimado (meses sin obligaciones cargadas): se repiten las de tres meses antes. Al cargarlas en Obligaciones, reemplazan a la estimación.</>}</p>
    </>
  )
}
