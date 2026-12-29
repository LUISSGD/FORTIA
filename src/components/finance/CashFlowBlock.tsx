"use client"

import { Fragment, useMemo, useState } from "react"
import { ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"
import { buildCashFlow, type CashFlowInput, type FlowGroup } from "@/lib/finance/cash-flow"

// Flujo de caja del Panel del negocio: todos los conceptos, mes a mes, para la meta de altas y renovación que se elija,
// o para un ingreso mensual fijo: entonces las altas son las que hagan falta para llegar a ese monto.
// El mes en curso no va en la tabla (solo es lo que falta cobrar y pagar, y se leía como el mes completo): va en la tarjeta "Cómo cierra".

const N = (n: number) => (Math.round(n) === 0 ? "–" : `${Math.round(n) < 0 ? "−" : ""}${Math.abs(Math.round(n)).toLocaleString("en-US")}`)
const total = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Set", "Oct", "Nov", "Dic"]
const short = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(2, 4)}`
const STEP = 1000, MAX_INCOME = 500000
const FULL = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre"]
const full = (ym: string) => FULL[Number(ym.slice(5, 7)) - 1]
const S = (n: number) => `${Math.round(n) < 0 ? "−" : ""}S/ ${Math.abs(Math.round(n)).toLocaleString("en-US")}`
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
  const [income, setIncome] = useState<number | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const f = useMemo(() => buildCashFlow(flow, rate / 100, paceFor(n), income ?? undefined), [flow, rate, n, income]) // eslint-disable-line react-hooks/exhaustive-deps
  const groups = [...f.income, ...f.bills, f.paid].map((g) => g.label)
  const all = groups.every((g) => open.includes(g))
  const months = f.months.slice(1), next = (xs: number[]) => xs.slice(1)
  const span = months.length + 1
  const paidIn = f.months.find((_, k) => Math.round(f.netDebt[k]) === 0)
  const ahead = f.months.length - 1, last = f.months.at(-1)!
  const average = (xs: number[]) => total(xs.slice(1)) / Math.max(1, ahead)
  const shown = income ?? Math.round(average(f.incomeTotal))
  const joined = f.sales.slice(1).map((v) => v / Math.max(1, paceFor(1)))
  const result = average(f.result)
  const change = (v: number) => { setDraft(null); setIncome(Math.min(MAX_INCOME, Math.max(STEP, v))) }
  const type = (text: string) => {
    const digits = text.replace(/\D/g, "").slice(0, 6)
    setDraft(digits)
    setIncome(Number(digits) > 0 ? Math.min(MAX_INCOME, Number(digits)) : null)
  }
  // Cierre del mes en curso: con lo que hay y lo que falta cobrar se paga una parte de lo que se debe
  const got = flow.projection.received, collected = got.newSales + got.renewals + got.other
  const thisMonth = full(f.months[0]), nextMonth = full(months[0])
  const owedNow = f.pending[0] + f.paid.cells[0], left = f.netDebt[0], spare = f.closing[0] - f.pending[0]
  const closeRows = [
    { label: "Tengo hoy", hint: "Caja y banco", value: f.opening[0] },
    { label: "Me falta cobrar", hint: `Estimado hasta fin de ${thisMonth}`, value: f.incomeTotal[0] },
    { label: "Debo hoy", hint: `Lo atrasado y lo que falta pagar de ${thisMonth}`, value: -owedNow },
  ]
  const detail = [
    { title: "Me falta cobrar", rows: f.income.flatMap((g) => g.rows.map((x) => ({ label: g.label === "Renovaciones de alumnos actuales" ? `Renovaciones: ${x.label}` : x.label, value: x.cells[0] }))) },
    { title: "Qué se paga primero", rows: f.paid.rows.map((x) => ({ label: x.label, value: x.cells[0] })) },
  ].map((d) => ({ ...d, rows: d.rows.filter((x) => Math.round(x.value) !== 0) }))
  const cards = [
    { label: "Resultado mensual promedio", value: `${result < -0.5 ? "−" : ""}S/ ${N(Math.abs(result))}`, hint: "Ingresos menos obligaciones e IGV adicional", bad: result < -0.5 },
    { label: `Deuda a ${short(last)}`, value: `S/ ${Math.round(f.netDebt.at(-1)!).toLocaleString("en-US")}`, hint: `Parte de S/ ${N(f.netDebt[0])} en ${short(f.months[0])}`, bad: f.netDebt.at(-1)! > f.netDebt[0] },
    { label: "Deuda saldada en", value: paidIn ? short(paidIn) : "No se salda", hint: paidIn ? `Caja a ${short(last)}: S/ ${N(f.closing.at(-1)!)}` : "En este período", bad: !paidIn },
    { label: income === null ? "Altas por mes" : "Altas necesarias por mes", value: average(f.sales) / Math.max(1, paceFor(1)) < 0.05 ? "0" : (joined.reduce((a, b) => a + b, 0) / Math.max(1, ahead)).toFixed(income === null ? 0 : 1), hint: income === null ? `Con ${rate} % de renovación` : `Entre ${Math.floor(Math.min(...joined))} y ${Math.ceil(Math.max(...joined))} según el mes, con ${rate} % de renovación`, bad: false },
  ]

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
          {[...next(g.cells), total(next(g.cells))].map((v, k) => <td key={k} className={cn(cellCls, "font-medium text-gray-900")}>{N(v)}</td>)}
        </tr>
        {on && g.rows.filter((r) => next(r.cells).some((v) => Math.round(v) !== 0)).map((r) => <Line key={r.label} label={r.label} cells={next(r.cells)} sum={total(next(r.cells))} />)}
      </Fragment>
    )
  }
  const pills = (label: string, value: number | null, set: (v: number) => void, options: { value: number; label: string }[]) => (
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
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-[5fr_4fr_4fr]">
        {pills("Altas por mes", income === null ? n : null, (v) => { setN(v); setIncome(null); setDraft(null) }, joins)}
        {pills("Tasa de renovación", rate, setRate, rates)}
        <div>
          <label htmlFor="flow-income" className="mb-1.5 block text-sm font-medium text-gray-800">Ingreso total al mes</label>
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" aria-label="Bajar S/ 1,000" onClick={() => change((Math.ceil(shown / STEP) - 1) * STEP)} className="size-11 rounded-lg border border-gray-300 bg-white text-lg font-medium text-gray-800 hover:bg-gray-50">−</button>
            <div className={cn("flex h-11 items-center gap-1.5 rounded-lg border px-3 focus-within:ring-2 focus-within:ring-[#0f1f3d]", income === null ? "border-gray-300" : "border-[#0f1f3d] ring-1 ring-[#0f1f3d]")}>
              <span className="text-sm text-gray-600">S/</span>
              <input id="flow-income" inputMode="numeric" autoComplete="off" value={draft === null ? shown.toLocaleString("en-US") : draft && Number(draft).toLocaleString("en-US")}
                onFocus={(e) => e.currentTarget.select()} onChange={(e) => type(e.target.value)} onBlur={() => setDraft(null)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur() }}
                className="w-20 bg-transparent text-base font-semibold tabular-nums text-gray-900 outline-none" />
            </div>
            <button type="button" aria-label="Subir S/ 1,000" onClick={() => change((Math.floor(shown / STEP) + 1) * STEP)} className="size-11 rounded-lg border border-gray-300 bg-white text-lg font-medium text-gray-800 hover:bg-gray-50">+</button>
          </div>
        </div>
      </div>
      <p className="mt-2 text-sm text-gray-600">
        {income === null ? <>El ingreso es el promedio de {short(f.months[1])} a {short(last)} con esas altas y esa renovación. Puede cambiarse para ver otro escenario.</>
          : <>Cada mes desde {short(f.months[1])} ingresan S/ {N(income)}. Las renovaciones siguen la tasa elegida y las altas completan el monto. <button type="button" onClick={() => { setIncome(null); setDraft(null) }} className="font-medium text-gray-900 underline">Volver a las altas por mes</button></>}
      </p>
      {f.capped.length > 0 && <p className="mt-2 text-sm text-amber-800">En {f.capped.length === ahead ? "todos los meses" : f.capped.map(short).join(", ")} el monto no supera lo que ya se espera de renovaciones y otros ingresos: no harían falta altas.</p>}
      <dl className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4" aria-live="polite">
        {cards.map((c) => (
          <div key={c.label} className="rounded-xl bg-gray-50 p-3">
            <dt className="text-sm text-gray-700">{c.label}</dt>
            <dd className={cn("text-xl font-bold tabular-nums", c.bad ? "text-red-700" : "text-gray-900")}>{c.value}</dd>
            <dd className="text-xs text-gray-600">{c.hint}</dd>
          </div>
        ))}
      </dl>
      <section aria-label={`Cómo cierra ${thisMonth}`} className="mt-4 max-w-xl rounded-xl border border-blue-200 bg-blue-50 p-4 text-gray-900">
        <h3 className="font-bold">Cómo cierra {thisMonth}</h3>
        <dl className="mt-2 text-sm">
          {closeRows.map((c) => (
            <div key={c.label} className="flex items-baseline justify-between gap-3 border-b border-blue-200 py-2">
              <dt><span className="font-medium">{c.label}</span><span className="block text-xs text-gray-600">{c.hint}</span></dt>
              <dd className="shrink-0 text-base font-semibold tabular-nums">{S(c.value)}</dd>
            </div>
          ))}
          <div className="flex items-baseline justify-between gap-3 pt-2.5">
            <dt className="font-bold">{left >= 0.5 ? "Quedo debiendo" : "Me queda en caja"}</dt>
            <dd className={cn("shrink-0 text-xl font-bold tabular-nums", left >= 0.5 && "text-red-700")}>{S(left >= 0.5 ? left : spare)}</dd>
          </div>
        </dl>
        <p className="mt-2 text-sm text-gray-700">{left >= 0.5 && <>Todo lo que hay se usa para pagar: {nextMonth} empieza con la caja en cero y esa deuda. </>}En {thisMonth} ya ingresaron {S(collected)}; lo que queda de ese dinero está en “Tengo hoy”.</p>
        <details className="mt-1 text-sm">
          <summary className="flex min-h-10 cursor-pointer items-center font-medium underline">Ver detalle</summary>
          <div className="grid gap-4 sm:grid-cols-2">
            {detail.map((d) => (
              <div key={d.title}>
                <p className="font-semibold">{d.title}</p>
                <ul>{d.rows.map((x) => <li key={x.label} className="flex justify-between gap-3 py-0.5"><span className="text-gray-700">{x.label}</span><span className="tabular-nums">{N(x.value)}</span></li>)}</ul>
              </div>
            ))}
          </div>
        </details>
      </section>
      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="text-sm text-gray-600">Desde {nextMonth}, montos en soles</p>
        <button type="button" onClick={() => setOpen(all ? [] : groups)} className="min-h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-800 hover:bg-gray-50">{all ? "Ocultar detalle" : "Ver todos los conceptos"}</button>
      </div>
      <div className="mt-2 overflow-x-auto" tabIndex={0} role="region" aria-label="Flujo de caja por concepto">
        <table className="w-full border-collapse text-sm" style={{ minWidth: 150 + span * 62 }}>
          <thead><tr className="border-b-2 border-gray-900 text-gray-900">
            <th scope="col" className={cn(sticky, "w-36 min-w-36 bg-white font-bold md:w-48 md:min-w-48")}>Concepto</th>
            {months.map((m) => <th key={m} scope="col" className={cn(cellCls, "font-bold")}>{short(m)}{flow.estimated.includes(m) && <sup className="font-normal">e</sup>}</th>)}
            <th scope="col" className={cn(cellCls, "font-bold")}>Total</th>
          </tr></thead>
          <tbody>
            <Line label="Caja al inicio" cells={next(f.opening)} sum={f.opening[1]} tone="total" />
            <Section span={span}>Ingresos</Section>
            {f.income.map(renderGroup)}
            <Line label="Total de ingresos" cells={next(f.incomeTotal)} sum={total(next(f.incomeTotal))} tone="total" />
            <Section span={span}>Obligaciones</Section>
            {f.bills.map(renderGroup)}
            <Line label="Total de obligaciones" cells={next(f.billsTotal)} sum={total(next(f.billsTotal))} tone="total" />
            <Line label="Flujo del mes" cells={next(f.result)} sum={total(next(f.result))} tone="total" />
            <Section span={span}>Deuda</Section>
            {renderGroup(f.paid)}
            <Line label="Caja al cierre" cells={next(f.closing)} sum={f.closing.at(-1)!} tone="total" />
            <Line label="Saldos pendientes al cierre" cells={next(f.pending)} sum={f.pending.at(-1)!} tone="total" />
            <Line label="Deuda neta (saldos menos caja)" cells={next(f.netDebt)} sum={f.netDebt.at(-1)!} tone="total" />
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm text-gray-600">Lo que falta cobrar de {thisMonth} usa la tasa de renovación actual. Los saldos se pagan en este orden: equipo, tributos, servicios, alquiler, detracciones, edificio y el resto. Es una propuesta que requiere acuerdo con cada acreedor. Una caja en rojo indica que falta financiamiento.{flow.estimated.length > 0 && <><br /><sup>e</sup> Estimado (meses sin obligaciones cargadas): se repiten las de tres meses antes. Al cargarlas en Obligaciones, reemplazan a la estimación.</>}</p>
    </>
  )
}
