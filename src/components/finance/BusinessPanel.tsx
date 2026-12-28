"use client"

import { useMemo, useState } from "react"
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { cn } from "@/lib/utils"
import { PAYOFF_YEARS, projectPayoff, projectTargets } from "@/lib/finance/sales-rules"
import CashFlowBlock from "./CashFlowBlock"
import BoardSummary, { type Decision, type Signal } from "./BoardSummary"
import MonthStatus from "./MonthStatus"
import PanelLink, { PanelEmbedded } from "./PanelLink"
import type { BusinessPanelData, PanelPerson } from "@/lib/finance/business-panel"

// Panel del negocio: una pregunta por bloque, de lo más urgente a lo más detallado.

const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Setiembre", "Octubre", "Noviembre", "Diciembre"]
const name = (ym: string) => MONTHS[Number(ym.slice(5, 7)) - 1]
const low = (ym: string) => name(ym).toLowerCase()
const full = (ym: string) => `${low(ym)} ${ym.slice(0, 4)}`
const short = (ym: string) => name(ym).slice(0, 3)
const S = (n: number) => `${Math.round(n) < 0 ? "−" : ""}S/\u00a0${Math.abs(Math.round(n)).toLocaleString("en-US")}`
const dm = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
/** Altas por mes que compara el directorio (pedido de Luis, 22/12/2026) */
const JOINS = [10, 16, 20]
const COLOR = { a: "#257de0", b: "#f47230", c: "#00b894", d: "#f2a600" }

function Block({ id, title, hint, children }: { id?: string; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 rounded-xl border border-gray-200 bg-white p-4 md:p-5">
      <h2 className="text-lg font-bold text-gray-900">{title}</h2>
      {hint && <p className="mt-0.5 text-sm text-gray-600">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}
function Tile({ label, value, hint, bad }: { label: string; value: string; hint: string; bad?: boolean }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-3 md:p-4">
      <p className="text-sm text-gray-600">{label}</p>
      <p className={cn("mt-1 whitespace-nowrap text-xl font-bold md:text-3xl", bad ? "text-red-700" : "text-gray-900")}>{value}</p>
      <p className="mt-1 text-xs text-gray-600 md:text-sm">{hint}</p>
    </div>
  )
}
function Pills<T extends string | number>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}
          className={cn("min-h-10 rounded-lg border px-3 text-sm font-medium", o.value === value ? "border-[#0f1f3d] bg-[#0f1f3d] text-white" : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50")}>{o.label}</button>
      ))}
    </div>
  )
}
function Slider({ label, value, text, min, max, step, onChange }: { label: string; value: number; text: string; min: number; max: number; step: number; onChange: (n: number) => void }) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between gap-2 text-sm text-gray-700">{label}<b className="whitespace-nowrap text-base text-gray-900">{text}</b></span>
      <input type="range" className="mt-2 h-6 w-full accent-[#0f1f3d]" value={value} min={min} max={max} step={step} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  )
}
function Row({ label, value, strong, sign }: { label: React.ReactNode; value: number; strong?: boolean; sign?: string }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-3 py-1.5 text-sm", strong && "border-t border-gray-300 pt-2 text-base font-bold")}>
      <span className={strong ? "text-gray-900" : "text-gray-700"}>{label}</span>
      <span className="whitespace-nowrap tabular-nums text-gray-900">{sign && `${sign} `}{S(value)}</span>
    </div>
  )
}
function HBars({ rows }: { rows: { label: string; hint?: string; pen: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.pen))
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="text-gray-800">{r.label}{r.hint && <span className="text-gray-500"> · {r.hint}</span>}</span>
            <b className="whitespace-nowrap tabular-nums text-gray-900">{S(r.pen)}</b>
          </div>
          <div className="mt-1 h-2 rounded-r" style={{ width: `${Math.max(1, (r.pen / max) * 100)}%`, background: COLOR.a }} />
        </li>
      ))}
    </ul>
  )
}

type CompareRow = { group?: string; label: string; hint?: string; cells: string[]; strong?: boolean }
/** Tabla de tres escenarios: en el celular, el concepto va arriba y las tres cifras debajo */
function Compare({ label, heads, rows }: { label: string; heads: string[]; rows: CompareRow[] }) {
  return (
    <div role="table" aria-label={label} className="text-sm">
      <div role="row" className="grid grid-cols-3 gap-x-2 border-b-2 border-gray-900 pb-2 md:grid-cols-[minmax(0,1.7fr)_repeat(3,minmax(0,1fr))]">
        <span role="columnheader" className="hidden md:block"><span className="sr-only">Concepto</span></span>
        {heads.map((h) => <span key={h} role="columnheader" className="text-right font-bold text-gray-900">{h}</span>)}
      </div>
      {rows.map((t) => (
        <div key={t.label}>
          {t.group && <p className="bg-gray-100 px-2 py-1.5 font-semibold text-gray-900">{t.group}</p>}
          <div role="row" className="grid grid-cols-3 gap-x-2 border-b border-gray-200 py-2 md:grid-cols-[minmax(0,1.7fr)_repeat(3,minmax(0,1fr))] md:items-center">
            <span role="rowheader" className="col-span-3 px-2 md:col-span-1"><span className={cn("text-gray-900", t.strong && "font-bold")}>{t.label}</span>{t.hint && <span className="block text-xs text-gray-600">{t.hint}</span>}</span>
            {t.cells.map((c, k) => <span key={k} role="cell" className={cn("mt-1 text-right tabular-nums text-gray-900 md:mt-0", t.strong && "font-bold")}>{c}</span>)}
          </div>
        </div>
      ))}
    </div>
  )
}

type Tab = "gone" | "joined" | "renewed" | "due"
const NOW = { active: "Activo", due: "Vencido, pendiente de renovar", gone: "Dado de baja" }
function People({ list, tab }: { list: PanelPerson[]; tab: Tab }) {
  if (!list.length) return <p className="py-6 text-center text-sm text-gray-600">Sin registros en este mes.</p>
  const verb = { gone: "Venció", joined: "Alta", renewed: "Pagó", due: "Vence" }[tab]
  return (
    <ul className="divide-y divide-gray-100">
      {[...list].sort((a, b) => a.date.localeCompare(b.date)).map((p, i) => (
        <li key={`${p.clientId}-${i}`} className="flex items-start justify-between gap-3 py-2.5">
          <div className="min-w-0">
            <PanelLink href={`/coaching/clients/${p.clientId}`} className="font-medium text-gray-900 hover:underline">{p.name}</PanelLink>
            <p className="text-sm text-gray-600">{p.plan}</p>
            {(p.note || p.now) && <p className="text-sm text-gray-800">{p.note ?? NOW[p.now!]}</p>}
          </div>
          <div className="shrink-0 text-right">
            <p className="font-semibold tabular-nums text-gray-900">{S(p.amount)}</p>
            <p className="text-sm text-gray-600">{verb} {dm(p.date)}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}

export default function BusinessPanel({ data, embedded = false }: { data: BusinessPanelData; embedded?: boolean }) {
  const { projection: P, goals, focus, month, history } = data
  const real = data.realRate
  const [rate, setRate] = useState(goals.retention)
  const [catchUp, setCatchUp] = useState(goals.catchUpMonths)
  const [who, setWho] = useState(month)
  const [tab, setTab] = useState<Tab>("gone")
  const normal = Math.round(P.pace / P.ticket)
  const [sim, setSim] = useState({ rate: goals.retention, clients: normal, cut: 0 })

  const run = (r: number, o: { clients?: number; cut?: number; months?: number } = {}) =>
    projectTargets({
      ...P,
      pace: o.clients === undefined ? P.pace : normal ? (o.clients * P.pace) / normal : o.clients * P.ticket,
      goals: { ...goals, catchUpMonths: o.months ?? goals.catchUpMonths },
      obligations: Object.fromEntries(P.months.map((m, k) => [m, Math.max(0, (P.obligations[m] ?? 0) - (k ? o.cut ?? 0 : 0))])),
    }, r / 100)

  // ── Hoy
  const same = useMemo(() => run(real), [data]) // eslint-disable-line react-hooks/exhaustive-deps
  const startDebt = same[0].paceDebt
  const lastMonth = P.months.at(-1)!
  const gap = P.owedNow - (P.cash ?? 0)
  const monthCost = P.obligations[focus] ?? 0
  const breakEven = Math.ceil(Math.max(0, monthCost - P.otherAvg) / Math.max(1, data.base.perClient))

  // ── Cuánto falta vender
  const target = run(rate, { months: catchUp }).find((t) => t.month === focus)!
  const extra = target.newSales + target.catchUp
  const scenarios = [...new Set([real, goals.retention, 100])].map((r) => {
    const t = run(r, { months: catchUp }), f = t.find((x) => x.month === focus)!
    const ahead = t.slice(1)
    return { r, label: r === 100 ? "Máximo teórico" : r === real ? "Actual" : "Meta", min: f.newSales, all: f.newSales + f.catchUp, clients: f.totalClients, june: t.at(-1)!.paceDebt, result: sum(ahead.map((x) => x.paceResult)) / ahead.length, vat: sum(ahead.map((x) => x.extraVat)) / ahead.length, paidIn: t.find((x) => x.paceDebt === 0)?.month ?? null }
  })

  /** Alumnos nuevos por mes, siempre los mismos, para no deber nada en el último mes proyectado */
  const evenFor = (r: number) => { for (let n = 0; n <= 80; n++) if (run(r, { clients: n }).at(-1)!.paceDebt === 0) return n; return null }
  const even = useMemo(() => evenFor(rate), [rate, data]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Escenarios por altas: con la tasa meta, la real y una intermedia
  const paceFor = (n: number) => (normal ? (n * P.pace) / normal : n * P.ticket)
  const joinRates = [...new Set([goals.retention, Math.round((real + goals.retention) / 2), real])].sort((a, b) => b - a)
  const byJoins = useMemo(() => JOINS.map((n) => {
    const pace = paceFor(n)
    return { n, pace, runs: joinRates.map((r) => projectPayoff({ ...P, pace, goals }, r / 100)) }
  }), [data]) // eslint-disable-line react-hooks/exhaustive-deps
  const main = joinRates.indexOf(goals.retention)
  const debtIn = (m: string) => byJoins.map((x) => S(x.runs[main].months.find((t) => t.month === m)!.paceDebt))
  const joinTable: CompareRow[] = [
    { group: `Con la tasa de renovación meta (${goals.retention} %)`, label: "Venta nueva al mes", hint: `Hoy: ${S(P.pace)} en promedio`, cells: byJoins.map((x) => S(x.pace)) },
    { label: `Resultado de ${full(P.months[1])}`, hint: "Ingresos menos obligaciones e IGV adicional", cells: byJoins.map((x) => S(x.runs[main].months[1].paceResult)) },
    { label: "IGV adicional al mes", hint: `Promedio de ${low(P.months[1])} a ${full(lastMonth)}`, cells: byJoins.map((x) => S(sum(x.runs[main].months.slice(1, P.months.length).map((t) => t.extraVat)) / (P.months.length - 1))) },
    { label: `Deuda a ${full(P.months[2])}`, cells: debtIn(P.months[2]) },
    { label: `Deuda a ${full(lastMonth)}`, hint: `Parte de ${S(startDebt)} al cierre de ${full(month)}`, cells: debtIn(lastMonth), strong: true },
    ...joinRates.map((r, k) => ({
      group: k ? undefined : "Mes en que se salda la deuda",
      label: `Si renueva el ${r} %`, hint: r === goals.retention ? "Meta" : r === real ? "Tasa actual" : "Punto intermedio", strong: r === goals.retention,
      cells: byJoins.map((x) => { const m = x.runs[k].paidIn; return m ? `${short(m)} ${m.slice(0, 4)}` : "No se salda" }),
    })),
  ]

  // ── Simulador
  const mine = run(sim.rate, sim)
  const simDebt = mine.at(-1)!.paceDebt
  const free = mine.find((m) => m.paceDebt === 0)
  const needed = useMemo(() => {
    for (let n = 0; n <= 80; n++) if (run(sim.rate, { cut: sim.cut, clients: n }).at(-1)!.paceDebt === 0) return n
    return null
  }, [sim.rate, sim.cut, data]) // eslint-disable-line react-hooks/exhaustive-deps
  const chart = P.months.map((m, k) => ({ month: short(m), "Escenario actual": same[k].paceDebt, "Escenario simulado": mine[k].paceDebt }))

  // ── Personas
  const group = data.people.find((p) => p.month === who)!
  const pastPeople = data.people.filter((p) => p.month <= month)
  const maxFlow = Math.max(1, ...pastPeople.flatMap((p) => [p.joined.length, p.gone.length]))
  const closed = pastPeople.filter((p) => p.month < month)
  const inN = sum(closed.map((p) => p.joined.length)), outN = sum(closed.map((p) => p.gone.length))
  const maxMoney = Math.max(1, ...history.flatMap((h) => [h.income, h.obligations ?? 0]))
  const top = data.owed[0]
  const T = data.trials

  // ── Resumen para el directorio
  const juneSame = same.at(-1)!.paceDebt, juneGoal = run(goals.retention).at(-1)!.paceDebt
  const goalClients = useMemo(() => evenFor(goals.retention), [data]) // eslint-disable-line react-hooks/exhaustive-deps
  const st = data.status[0]
  const pending = [...st.toCollect, ...st.balances], pendingPen = sum(pending.map((p) => p.amount))
  const big = [...pending].sort((a, b) => b.amount - a.amount).slice(0, 3)
  const since = history.filter((h) => !h.current).slice(-3)
  const period = since.length ? `${low(since[0].month)} a ${full(since.at(-1)!.month)}` : full(month)
  // Misma cifra que "Renovaciones" en Ingresos y obligaciones: ahí van también los exalumnos que volvieron
  const renewalAvg = sum(since.map((h) => h.renewalIncome)) / Math.max(1, since.length)
  const joins = (P.pace / Math.max(1, P.ticket)).toFixed(1)
  const costAvg = sum(P.months.slice(1).map((m) => P.obligations[m] ?? 0)) / Math.max(1, P.months.length - 1)
  const signals: Signal[] = [
    { label: "Deuda neta de caja", value: S(gap), level: gap <= 0 ? "ok" : gap > monthCost ? "bad" : "warn", hint: `Obligaciones pendientes ${S(P.owedNow)} − caja ${S(P.cash ?? 0)}${data.cash ? ` al ${dm(data.cash.date)}` : ""}` },
    { label: "Tasa de renovación", value: `${real} %`, level: real >= goals.retention ? "ok" : real >= goals.retention - 10 ? "warn" : "bad", hint: `Meta: ${goals.retention} %. Medida en ${data.settledCount} planes vencidos hace 30 a 120 días` },
    { label: "Alumnos activos", value: String(data.base.clients), level: data.base.clients >= breakEven ? "ok" : data.base.clients >= breakEven * 0.8 ? "warn" : "bad", hint: `Punto de equilibrio: ${breakEven} alumnos con ingreso mensual promedio de ${S(data.base.perClient)}` },
    { label: "Altas por mes", value: joins, level: goalClients !== null && normal >= goalClients ? "ok" : goalClients !== null && normal >= goalClients * 0.8 ? "warn" : "bad", hint: goalClients === null ? "Con la tasa meta, las altas no bastan para saldar la deuda" : `Promedio ${period}. Requeridas: ${goalClients} para saldar la deuda a ${full(lastMonth)}` },
  ]
  const decisions: Decision[] = [
    ...(pendingPen > 0 ? [{ title: `Cobranza pendiente de ${low(month)}`, amount: S(pendingPen), why: `${plural(st.toCollect.length, "renovación", "renovaciones")} y ${plural(st.balances.length, "saldo", "saldos")} por cobrar. Mayor monto: ${big.map((p) => `${p.name} (${S(p.amount)})`).join(", ")}.`, ask: "responsable y fecha de gestión por alumno.", href: "#mes" }] : []),
    ...(top ? [{ title: `Plan de pago: ${top.concept}`, amount: S(top.pen), why: `Representa el ${Math.round((top.pen / P.owedNow) * 100)} % de las obligaciones pendientes (${top.months.map(full).join(", ")}).`, ask: "propuesta de cuotas al acreedor y orden de prioridad de los pagos.", href: "#deuda" }] : []),
    ...(real < goals.retention ? [{ title: `Elevar la tasa de renovación de ${real} % a ${goals.retention} %`, amount: `− ${S(juneSame - juneGoal)} de deuda`, why: `Con el mismo nivel de ventas nuevas (${S(P.pace)} al mes), la deuda a ${full(lastMonth)} sería de ${S(juneGoal)} en lugar de ${S(juneSame)}.`, ask: "responsable de contactar a cada alumno 10 días antes del vencimiento.", href: "#escenarios" }] : []),
    ...(goalClients !== null && goalClients > normal ? [{ title: "Incrementar las altas mensuales", amount: `de ${joins} a ${goalClients} por mes`, why: `Junto con una tasa de renovación de ${goals.retention} %, permite saldar la deuda a ${full(lastMonth)}. Las reincorporaciones de exalumnos se cuentan como altas.`, ask: "si la meta es viable o si se amplía el plazo para pagar la deuda.", href: "#meta" }] : []),
    { title: "Revisión de gastos fijos", amount: `${S(monthCost)} al mes`, why: `Cada S/ 1,000 de reducción mensual disminuye la deuda a ${full(lastMonth)} en ${S(juneSame - run(real, { cut: 1000 }).at(-1)!.paceDebt)}. Rubro principal: ${data.costs[0]?.label.toLowerCase() ?? "alquiler"} (${Math.round(((data.costs[0]?.pen ?? 0) / Math.max(1, monthCost)) * 100)} %).`, ask: "rubros por renegociar, reducir o eliminar.", href: "#deuda" },
  ]
  const table: CompareRow[] = [
    { group: "Supuestos", label: "Tasa de renovación", hint: "Planes que se renuevan de cada 100 que vencen", cells: scenarios.map((x) => `${x.r} %`) },
    { label: "Ventas nuevas al mes", hint: `Promedio real de ${period}: ${joins} altas de ${S(P.ticket)}`, cells: scenarios.map(() => S(P.pace)) },
    { label: "Otros ingresos al mes", hint: `Pases, productos y nutrición. Promedio real de ${period}`, cells: scenarios.map(() => S(P.otherAvg)) },
    { label: "Obligaciones al mes", hint: `Promedio cargado de ${low(P.months[1])} a ${full(lastMonth)}`, cells: scenarios.map(() => S(costAvg)) },
    { label: "IGV adicional al mes", hint: "Por cobrar más que en un mes promedio. Promedio del período", cells: scenarios.map((x) => S(x.vat)) },
    { group: `Resultado a ${full(lastMonth)}`, label: "Resultado mensual promedio", hint: "Ingresos menos obligaciones e IGV adicional", cells: scenarios.map((x) => S(x.result)) },
    { label: "Deuda proyectada", hint: `Parte de ${S(startDebt)} al cierre de ${full(month)}`, cells: scenarios.map((x) => (x.june === 0 && x.paidIn ? `S/\u00a00 (${low(x.paidIn)})` : S(x.june))), strong: true },
    { group: `Venta nueva requerida en ${full(focus)}`, label: "Para cubrir el mes", hint: `Obligaciones más ${goals.margin} % de contingencia. La deuda se mantiene`, cells: scenarios.map((x) => S(x.min)) },
    { label: `Para cubrir el mes y pagar la deuda en ${catchUp} meses`, cells: scenarios.map((x) => S(x.all)), strong: true },
    { label: "Altas equivalentes", hint: `A ${S(P.ticket)} por alta`, cells: scenarios.map((x) => String(x.clients)) },
  ]

  return (
    <PanelEmbedded value={embedded}>
    <div className="mx-auto max-w-6xl space-y-4">
      <header>
        <h1 className="text-2xl font-bold text-gray-900">Panel del negocio</h1>
        <p className="text-sm text-gray-600">Información al {dm(data.today)}/{data.today.slice(0, 4)}. Cifras en soles; los montos en dólares se convierten al tipo de cambio registrado.</p>
      </header>

      <nav aria-label="Secciones" className="flex flex-wrap gap-2 text-sm">
        {[["mes", "Avance del mes"], ["meta", "Metas del mes"], ["escenarios", "Renovación"], ["altas", "Altas por mes"], ["flujo", "Flujo de caja"], ["simulador", "Simulador"], ["alumnos", "Altas y bajas"], ["dinero", "Ingresos"], ["deuda", "Deuda y gastos"], ["metodo", "Metodología"]].map(([id, l]) => <a key={id} href={`#${id}`} className="flex min-h-10 items-center whitespace-nowrap rounded-lg border border-gray-300 bg-white px-3 text-gray-800 hover:bg-gray-50">{l}</a>)}
      </nav>

      <BoardSummary signals={signals} decisions={decisions}
        headline={juneSame > startDebt ? `Déficit proyectado: ${S((juneSame - startDebt) / (P.months.length - 1))} al mes` : `Superávit proyectado: la deuda se reduce ${S((startDebt - juneSame) / (P.months.length - 1))} al mes`}
        detail={<>De mantenerse la tasa de renovación en {real} % y las ventas nuevas en {S(P.pace)} al mes, la deuda pasaría de {S(startDebt)} al cierre de {full(month)} a <b>{S(juneSame)}</b> en {full(lastMonth)}.</>} />

      <MonthStatus data={data} closeDebt={startDebt} />

      <Block id="meta" title={`Venta nueva requerida (sin contar renovaciones): ${full(focus)}`} hint="El mes tiene dos metas que se suman: cobrar las renovaciones y vender altas. Juntas cubren las obligaciones y reducen la deuda.">
        <div className="grid gap-3 md:grid-cols-2">
          <div><p className="mb-1.5 text-sm font-medium text-gray-800">Tasa de renovación</p>
            <Pills label="Tasa de renovación" value={rate} onChange={setRate} options={scenarios.map((x) => ({ value: x.r, label: `${x.r} % · ${x.label}` }))} /></div>
          <div><p className="mb-1.5 text-sm font-medium text-gray-800">Plazo para pagar la deuda</p>
            <Pills label="Plazo para pagar la deuda" value={catchUp} onChange={setCatchUp} options={[...new Set([3, 6, 12, goals.catchUpMonths])].sort((a, b) => a - b).map((n) => ({ value: n, label: `${n} meses` }))} /></div>
        </div>
        <div className="mt-4 grid gap-5 md:grid-cols-2">
          <div>
            <Row label={`Obligaciones de ${low(focus)}`} value={target.obligations} />
            <Row sign="+" label={`Contingencia (${goals.margin} %)`} value={target.needed - target.obligations} />
            <Row sign="+" label={`Cuota de la deuda (${S(startDebt)} en ${catchUp} meses)`} value={target.catchUp} />
            <Row sign="−" label={`Meta 1: renovaciones (tasa de ${rate} %)`} value={target.renewals} />
            <Row sign="−" label="Otros ingresos (promedio de 3 meses)" value={target.other} />
            <Row strong label="Meta 2: venta nueva requerida" value={extra} />
          </div>
          <div className="space-y-3">
          <div className="rounded-xl bg-gray-50 p-4">
            <p className="text-sm font-medium text-gray-800">Meta 1: cobrar en renovaciones</p>
            <p className="text-3xl font-bold text-gray-900">{S(target.renewals)}</p>
            <p className="mt-2 text-[15px] text-gray-800">Supone que renueva el <b>{rate} %</b> de los planes que vencen.{rate > real && <> La tasa actual es de {real} %.</>}</p>
            <dl className="mt-3 text-sm text-gray-700">
              <div className="flex justify-between gap-3"><dt>Renovaciones promedio, {period} (con exalumnos que volvieron)</dt><dd className="whitespace-nowrap font-semibold text-gray-900">{S(renewalAvg)}</dd></div>
            </dl>
          </div>
          <div className="rounded-xl bg-gray-50 p-4">
            <p className="text-sm font-medium text-gray-800">Meta 2: vender en altas</p>
            <p className="text-3xl font-bold text-gray-900">{S(extra)}</p>
            <p className="mt-2 text-[15px] text-gray-800">Equivale a <b>{plural(target.totalClients, "alta", "altas")}</b> con un ticket promedio de {S(P.ticket)}. Incluye las reincorporaciones de exalumnos.</p>
            <dl className="mt-3 space-y-1.5 text-sm text-gray-700">
              <div className="flex justify-between gap-3"><dt>Mínimo para no aumentar la deuda</dt><dd className="whitespace-nowrap font-semibold text-gray-900">{S(target.newSales)}</dd></div>
              <div className="flex justify-between gap-3"><dt>Venta nueva promedio, {period}</dt><dd className="whitespace-nowrap font-semibold text-gray-900">{S(P.pace)}</dd></div>
            </dl>
            {even !== null && even < target.totalClients && <p className="mt-3 text-sm text-gray-700">Referencia: con {even} altas constantes por mes, la deuda se salda en {full(lastMonth)}. La meta de {low(focus)} es mayor porque incluye la contingencia y porque las altas nuevas aún no generan renovaciones.</p>}
          </div>
          </div>
        </div>
      </Block>

      <Block id="escenarios" title="Escenarios según la tasa de renovación" hint="Los tres escenarios comparten las mismas ventas nuevas, otros ingresos y obligaciones. Solo cambia la tasa de renovación.">
        <Compare label="Escenarios según la tasa de renovación" heads={scenarios.map((x) => x.label)} rows={table} />
        <p className="mt-3 text-sm text-gray-600">“Actual” usa la tasa medida. “Meta” es el objetivo definido por la gerencia. “Máximo teórico” supone que renuevan todos y sirve solo como límite de referencia. Un mes entre paréntesis indica cuándo se salda la deuda.</p>
      </Block>

      <Block id="altas" title="Escenarios según las altas por mes" hint={`Los tres escenarios comparten los otros ingresos y las obligaciones. Cambian las altas por mes; el promedio actual es de ${joins}.`}>
        <Compare label="Escenarios según las altas por mes" heads={JOINS.map((n) => `${n} altas`)} rows={joinTable} />
        <p className="mt-3 text-sm text-gray-600">“No se salda” significa que no ocurre en los {PAYOFF_YEARS} años proyectados. Después de {full(lastMonth)} se usa el promedio mensual de las obligaciones ({S(costAvg)}), por lo que las fechas lejanas son orientativas.</p>
      </Block>

      <Block id="flujo" title="Flujo de caja" hint={`De ${full(month)} a ${full(data.flow.projection.months.at(-1)!)}, por concepto. Se abre con la meta de ${JOINS.at(-1)} altas y ${goals.retention} % de renovación: es un objetivo, no un pronóstico. El promedio actual es de ${joins} altas y ${real} %. También se puede fijar el ingreso total del mes.`}>
        <CashFlowBlock flow={data.flow} paceFor={paceFor} defaultRate={goals.retention} defaultJoins={JOINS.at(-1)!}
          rates={joinRates.map((r) => ({ value: r, label: `${r} %${r === goals.retention ? " · Meta" : r === real ? " · Actual" : ""}` }))}
          joins={[...new Set([normal, ...JOINS])].map((n) => ({ value: n, label: n === normal ? "Ritmo actual" : `${n} altas` }))} />
      </Block>

      <Block id="simulador" title="Simulador" hint="Permite combinar las tres variables y ver su efecto en la deuda.">
        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
          <div className="space-y-5">
            <Slider label="Tasa de renovación" value={sim.rate} text={`${sim.rate} %`} min={30} max={100} step={1} onChange={(n) => setSim({ ...sim, rate: n })} />
            <Slider label="Altas por mes" value={sim.clients} text={String(sim.clients)} min={0} max={40} step={1} onChange={(n) => setSim({ ...sim, clients: n })} />
            <Slider label="Reducción mensual de gastos" value={sim.cut} text={S(sim.cut)} min={0} max={8000} step={250} onChange={(n) => setSim({ ...sim, cut: n })} />
            <dl className="space-y-2 rounded-xl bg-gray-50 p-4 text-[15px] text-gray-800" aria-live="polite">
              <div className="flex justify-between gap-3"><dt>Deuda a {full(lastMonth)}</dt><dd className="whitespace-nowrap font-bold text-gray-900">{S(simDebt)}</dd></div>
              <div className="flex justify-between gap-3"><dt>Variación frente a {full(month)}</dt><dd className="whitespace-nowrap font-bold text-gray-900">{simDebt > startDebt ? "+ " : ""}{S(simDebt - startDebt)}</dd></div>
              <div className="flex justify-between gap-3"><dt>Deuda saldada en</dt><dd className="font-bold text-gray-900">{free ? full(free.month) : "Fuera del período"}</dd></div>
              <div className="flex justify-between gap-3"><dt>Altas por mes para saldarla a {full(lastMonth)}</dt><dd className="font-bold text-gray-900">{needed ?? "Más de 80"}</dd></div>
            </dl>
          </div>
          <div>
            <p className="text-sm font-medium text-gray-800">Deuda proyectada al cierre de cada mes (miles de soles)</p>
            <div className="mt-2 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chart} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#e5e7eb" />
                  <XAxis dataKey="month" tickLine={false} axisLine={{ stroke: "#d1d5db" }} tick={{ fontSize: 13, fill: "#4b5563" }} />
                  <YAxis width={40} tickLine={false} axisLine={false} tick={{ fontSize: 13, fill: "#4b5563" }} tickFormatter={(v: number) => `${Math.round(v / 1000)}`} />
                  <Tooltip formatter={(v) => S(Number(v))} labelStyle={{ color: "#111827" }} itemStyle={{ color: "#111827" }} />
                  <Legend formatter={(v) => <span className="text-sm text-gray-800">{v}</span>} />
                  <Line isAnimationActive={false} dataKey="Escenario actual" stroke={COLOR.b} strokeWidth={2} strokeDasharray="6 4" dot={{ r: 4, strokeDasharray: "0" }} />
                  <Line isAnimationActive={false} dataKey="Escenario simulado" stroke={COLOR.a} strokeWidth={2} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-1 text-sm text-gray-600">Escenario actual: tasa de renovación de {real} % y ventas nuevas de {S(P.pace)} al mes.</p>
          </div>
        </div>
      </Block>

      <Block id="alumnos" title="Altas y bajas de alumnos" hint={`${closed.length ? `De ${low(closed[0].month)} a ${full(closed.at(-1)!.month)}: ${inN} altas, ${outN} bajas y ${data.stay.still} de esas altas siguen activas. ` : ""}Baja: plan vencido sin renovación y sin otro plan vigente. Alta: primer pago de un plan.`}>
        <div className="mb-2 flex gap-4 text-sm text-gray-800">
          <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm" style={{ background: COLOR.a }} />Altas</span>
          <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm" style={{ background: COLOR.b }} />Bajas</span>
        </div>
        <div className="space-y-1">
          {pastPeople.map((p) => {
            const net = p.joined.length - p.gone.length
            return (
              <button key={p.month} type="button" onClick={() => setWho(p.month)} aria-pressed={who === p.month} className={cn("grid w-full grid-cols-[84px_minmax(0,1fr)_68px] items-center gap-2 rounded-lg px-2 py-2 text-left text-sm", who === p.month ? "bg-gray-100" : "hover:bg-gray-50")}>
                <span className="font-medium text-gray-900">{name(p.month)}</span>
                <span className="space-y-0.5">
                  {([[p.joined.length, COLOR.a], [p.gone.length, COLOR.b]] as const).map(([n, c]) => (
                    <span key={c} className="flex items-center gap-1.5"><i className="h-3 rounded-r" style={{ width: `${(n / maxFlow) * 85}%`, background: c }} /><span className="tabular-nums text-gray-800">{n}</span></span>
                  ))}
                </span>
                <span className="text-right font-semibold tabular-nums text-gray-900">{net > 0 ? `+${net}` : net < 0 ? `−${-net}` : "0"}<span className="block text-xs font-normal text-gray-600">neto</span></span>
              </button>
            )
          })}
        </div>

        <div className="mt-5 space-y-3">
          <Pills label="Mes" value={who} onChange={setWho} options={data.people.map((p) => ({ value: p.month, label: name(p.month) }))} />
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4" role="group" aria-label="Lista">
            {([["gone", "Bajas"], ["joined", "Altas"], ["renewed", "Renovaciones"], ["due", "Pendientes de renovar"]] as const).map(([k, label]) => (
              <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)} className={cn("rounded-lg border p-2.5 text-left", tab === k ? "border-[#0f1f3d] ring-1 ring-[#0f1f3d]" : "border-gray-200 hover:bg-gray-50")}>
                <span className="block text-sm text-gray-700">{label}</span>
                <span className="text-xl font-bold text-gray-900">{group[k].length}</span>
                <span className="ml-1.5 text-sm tabular-nums text-gray-600">{S(sum(group[k].map((p) => p.amount)))}</span>
              </button>
            ))}
          </div>
          <People list={group[tab]} tab={tab} />
          {tab === "due" && group.due.length > 0 && <p className="text-sm text-gray-700">Cobro esperado según la probabilidad de renovación: {S(sum(group.due.map((p) => (p.amount * p.chance) / 100)))} de {S(sum(group.due.map((p) => p.amount)))}. <PanelLink hide className="font-medium underline" href="/finances/renovaciones">Registrar respuestas</PanelLink></p>}
        </div>
      </Block>

      <Block id="dinero" title="Ingresos y obligaciones por mes" hint="Barra: ingresos del mes por origen. Línea negra: obligaciones del mes.">
        <div className="mb-3 flex flex-wrap gap-4 text-sm text-gray-800">
          {([["Ventas nuevas", COLOR.a], ["Renovaciones", COLOR.c], ["Otros ingresos", COLOR.d]] as const).map(([l, c]) => <span key={l} className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm" style={{ background: c }} />{l}</span>)}
        </div>
        <div className="space-y-4">
          {history.map((h) => (
            <div key={h.month}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                <span className="font-medium text-gray-900">{name(h.month)}{h.current && " (a la fecha)"}</span>
                <span className="tabular-nums text-gray-700">Ingresos <b className="text-gray-900">{S(h.income)}</b>{h.obligations !== null && <> · Obligaciones {S(h.obligations)} · <b className={h.result! < 0 ? "text-red-700" : "text-gray-900"}>{h.result! < 0 ? "Déficit" : "Superávit"} {S(Math.abs(h.result!))}</b></>}</span>
              </div>
              <div className="relative mt-1 flex h-5 gap-0.5">
                {([["Ventas nuevas", h.newPen, COLOR.a], ["Renovaciones", h.renewalIncome, COLOR.c], ["Otros ingresos", h.other, COLOR.d]] as const).map(([l, v, c]) => <i key={l} title={`${l}: ${S(v)}`} className="h-full rounded-sm" style={{ width: `${(v / maxMoney) * 99}%`, background: c }} />)}
                {h.obligations !== null && <i title={`Obligaciones ${S(h.obligations)}`} className="absolute -top-1 -bottom-1 w-0.5 bg-gray-900" style={{ left: `${(h.obligations / maxMoney) * 99}%` }} />}
              </div>
              <p className="mt-1 text-xs text-gray-600">Ventas nuevas {S(h.newPen)} · Renovaciones {S(h.renewalIncome)} · Otros {S(h.other)}</p>
            </div>
          ))}
        </div>
        {history.some((h) => h.obligations === null) && <p className="mt-3 text-sm text-gray-600">{history.filter((h) => h.obligations === null).map((h) => name(h.month)).join(" y ")}: sin comparación, porque el registro de obligaciones está incompleto.</p>}
      </Block>

      <div id="deuda" className="grid scroll-mt-20 gap-4 lg:grid-cols-2">
        <Block title="Composición de la deuda" hint={`Total ${S(P.owedNow)}: ${S(P.arrears)} de meses anteriores y ${S(P.owedNow - P.arrears)} de ${full(month)}.`}>
          <HBars rows={[...data.owed.slice(0, 8).map((o) => ({ label: o.concept, hint: o.months.map(short).join(", "), pen: o.pen })), ...(data.owed.length > 8 ? [{ label: `Otros ${data.owed.length - 8} conceptos`, pen: sum(data.owed.slice(8).map((o) => o.pen)) }] : [])]} />
          <PanelLink hide href="/finances/obligaciones" className="mt-4 inline-block text-sm font-medium text-gray-900 underline">Actualizar pagos en Obligaciones</PanelLink>
        </Block>
        <Block title="Estructura de gastos" hint={`Obligaciones de ${full(focus)}: ${S(monthCost)}.`}>
          <HBars rows={data.costs.map((c) => ({ label: c.label, hint: `${Math.round((c.pen / Math.max(1, monthCost)) * 100)} %`, pen: c.pen }))} />
        </Block>
      </div>

      <Block id="pruebas" title="Conversión de clases de prueba" hint={`Del ${dm(data.trialsFrom)} al ${dm(data.today)}, según las clases registradas en la app.`}>
        <div className="grid grid-cols-3 gap-3">
          <Tile label="Agendadas" value={String(T.booked)} hint={T.unmarked ? `${T.unmarked} sin resultado registrado` : "Todas con resultado"} />
          <Tile label="Asistieron" value={String(T.attended)} hint={`${T.noShow} inasistencias`} />
          <Tile label="Inscritos" value={String(T.won)} hint={T.conversion === null ? "Sin datos" : `Conversión: ${T.conversion} % de asistentes`} />
        </div>
      </Block>

      <Block id="metodo" title="Metodología y supuestos">
        <dl className="grid gap-x-8 gap-y-3 text-sm text-gray-700 md:grid-cols-2">
          {([
            ["Deuda neta de caja", "Obligaciones en estado “Pendiente”, del mes y anteriores, menos el saldo de la cuenta registrado en el Plan del mes."],
            [`Deuda al cierre de ${full(month)}`, "Deuda neta de caja menos los cobros esperados hasta fin de mes. El detalle está en “Avance del mes”."],
            ["Tasa de renovación", `Planes renovados entre planes vencidos hace 30 a 120 días (${data.settledCount} casos). Los más recientes se excluyen porque aún pueden renovar.`],
            ["Ventas nuevas", `Primeros pagos de plan. El promedio de ${period} es de ${S(P.pace)} al mes: ${joins} altas de ${S(P.ticket)}.`],
            ["Otros ingresos", `Pases del día, productos y nutrición. Promedio de ${period}: ${S(P.otherAvg)} al mes.`],
            ["Obligaciones futuras", `Montos cargados en Obligaciones de ${low(P.months[1])} a ${full(lastMonth)}. Son estimaciones y pueden variar.`],
            ["IGV adicional", `Las obligaciones cargadas incluyen el IGV de un mes promedio (ingresos de ${S(P.usualIncome)}). Sobre lo que se cobre por encima se suma el 18 % incluido en el precio, que se paga el mes siguiente. Contabilidad debe validarlo.`],
            ["Contingencia", `${goals.margin} % sobre las obligaciones, para impuestos de las ventas adicionales e imprevistos. Se aplica solo a la meta de ventas.`],
            ["Punto de equilibrio", `Obligaciones de ${low(focus)} menos otros ingresos, entre el ingreso mensual promedio por alumno (${S(data.base.perClient)}).`],
          ] as const).map(([t, d]) => <div key={t}><dt className="font-semibold text-gray-900">{t}</dt><dd>{d}</dd></div>)}
        </dl>
      </Block>
    </div>
    </PanelEmbedded>
  )
}
