"use client"

import { useMemo, useState } from "react"
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { cn } from "@/lib/utils"
import { projectTargets } from "@/lib/finance/sales-rules"
import BoardSummary, { type Decision, type Signal } from "./BoardSummary"
import MonthStatus from "./MonthStatus"
import PanelLink, { PanelEmbedded } from "./PanelLink"
import type { BusinessPanelData, PanelPerson } from "@/lib/finance/business-panel"

// Panel del negocio: una pregunta por bloque, de lo más urgente a lo más detallado.

const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Setiembre", "Octubre", "Noviembre", "Diciembre"]
const name = (ym: string) => MONTHS[Number(ym.slice(5, 7)) - 1]
const low = (ym: string) => name(ym).toLowerCase()
const short = (ym: string) => name(ym).slice(0, 3)
const S = (n: number) => `${Math.round(n) < 0 ? "−" : ""}S/\u00a0${Math.abs(Math.round(n)).toLocaleString("en-US")}`
const dm = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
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

type Tab = "gone" | "joined" | "renewed" | "due"
const NOW = { active: "Sigue", due: "Venció, falta que renueve", gone: "Ya no está" }
function People({ list, tab }: { list: PanelPerson[]; tab: Tab }) {
  if (!list.length) return <p className="py-6 text-center text-sm text-gray-600">Nadie en este mes.</p>
  const verb = { gone: "Terminó", joined: "Entró", renewed: "Pagó", due: "Vence" }[tab]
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
    return { r, label: r === 100 ? "Si renuevan todos" : r === real ? "Como hasta ahora" : "Meta del equipo", min: f.newSales, all: f.newSales + f.catchUp, clients: f.totalClients, june: t.at(-1)!.paceDebt }
  })

  /** Alumnos nuevos por mes, siempre los mismos, para no deber nada en el último mes proyectado */
  const evenFor = (r: number) => { for (let n = 0; n <= 80; n++) if (run(r, { clients: n }).at(-1)!.paceDebt === 0) return n; return null }
  const even = useMemo(() => evenFor(rate), [rate, data]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Simulador
  const mine = run(sim.rate, sim)
  const simDebt = mine.at(-1)!.paceDebt
  const free = mine.find((m) => m.paceDebt === 0)
  const needed = useMemo(() => {
    for (let n = 0; n <= 80; n++) if (run(sim.rate, { cut: sim.cut, clients: n }).at(-1)!.paceDebt === 0) return n
    return null
  }, [sim.rate, sim.cut, data]) // eslint-disable-line react-hooks/exhaustive-deps
  const chart = P.months.map((m, k) => ({ month: short(m), "Si todo sigue igual": same[k].paceDebt, "Tu escenario": mine[k].paceDebt }))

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
  const signals: Signal[] = [
    { label: "Deuda por cubrir hoy", value: S(gap), level: gap <= 0 ? "ok" : gap > monthCost ? "bad" : "warn", hint: `${S(P.owedNow)} por pagar menos ${S(P.cash ?? 0)} en la cuenta${data.cash ? ` (al ${dm(data.cash.date)})` : ""}` },
    { label: "Renovación", value: `${real} %`, level: real >= goals.retention ? "ok" : real >= goals.retention - 10 ? "warn" : "bad", hint: `De cada 100 planes que vencen, renuevan ${real}. Meta: ${goals.retention}` },
    { label: "Alumnos con plan", value: String(data.base.clients), level: data.base.clients >= breakEven ? "ok" : data.base.clients >= breakEven * 0.8 ? "warn" : "bad", hint: `Con ${breakEven} pagando cada mes se cubren los gastos` },
    { label: "Alumnos nuevos al mes", value: String(normal), level: goalClients !== null && normal >= goalClients ? "ok" : goalClients !== null && normal >= goalClients * 0.8 ? "warn" : "bad", hint: goalClients === null ? "Con la renovación actual no alcanza" : `Promedio de 3 meses. Hacen falta ${goalClients} para no deber nada en ${low(lastMonth)}` },
  ]
  const decisions: Decision[] = [
    ...(pendingPen > 0 ? [{ title: `Cobrar lo pendiente de ${low(month)}`, amount: S(pendingPen), why: `${plural(st.toCollect.length, "renovación", "renovaciones")} y ${plural(st.balances.length, "saldo", "saldos")}. Lo más alto: ${big.map((p) => `${p.name} (${S(p.amount)})`).join(", ")}.`, ask: "quién llama a cada uno y para qué día.", href: "#mes" }] : []),
    ...(top ? [{ title: `Acordar cómo pagar ${top.concept}`, amount: S(top.pen), why: `Es el ${Math.round((top.pen / P.owedNow) * 100)} % de todo lo que se debe (${top.months.map(low).join(", ")}).`, ask: "si se pide pagar en cuotas y qué se paga primero.", href: "#deuda" }] : []),
    ...(real < goals.retention ? [{ title: `Subir la renovación de ${real} % a ${goals.retention} %`, amount: `${S(juneSame - juneGoal)} menos de deuda`, why: `Sin vender más a nuevos, la deuda de ${low(lastMonth)} bajaría de ${S(juneSame)} a ${S(juneGoal)}.`, ask: "quién habla con cada alumno 10 días antes de que venza su plan.", href: "#alumnos" }] : []),
    ...(goalClients !== null && goalClients > normal ? [{ title: "Traer más alumnos nuevos", amount: `de ${normal} a ${goalClients} por mes`, why: `Con la renovación en ${goals.retention} %, eso deja la deuda en cero en ${low(lastMonth)}. Un ex alumno que vuelve también cuenta.`, ask: "si esa meta es posible o si la deuda se paga en más meses.", href: "#meta" }] : []),
    { title: "Revisar los gastos fijos", amount: `${S(monthCost)} al mes`, why: `Cada S/ 1,000 menos al mes baja la deuda de ${low(lastMonth)} en ${S(juneSame - run(real, { cut: 1000 }).at(-1)!.paceDebt)}. Lo que más pesa es ${data.costs[0]?.label.toLowerCase() ?? "el alquiler"} (${Math.round(((data.costs[0]?.pen ?? 0) / Math.max(1, monthCost)) * 100)} %).`, ask: "qué gasto se puede bajar o quitar.", href: "#deuda" },
  ]

  return (
    <PanelEmbedded value={embedded}>
    <div className="mx-auto max-w-6xl space-y-4">
      <header>
        <h1 className="text-2xl font-bold text-gray-900">Panel del negocio</h1>
        <p className="text-sm text-gray-600">Datos al {dm(data.today)}. Los dólares están pasados a soles.</p>
      </header>

      <nav aria-label="Secciones" className="flex gap-2 flex-wrap text-sm">
        {[["mes", "El mes"], ["meta", "Meta de venta"], ["escenarios", "Escenarios"], ["alumnos", "Alumnos"], ["dinero", "Dinero"], ["deuda", "Deuda y gastos"], ["pruebas", "Clases de prueba"]].map(([id, l]) => <a key={id} href={`#${id}`} className="flex min-h-10 items-center whitespace-nowrap rounded-lg border border-gray-300 bg-white px-3 text-gray-800 hover:bg-gray-50">{l}</a>)}
      </nav>

      <BoardSummary monthlyGap={(juneSame - startDebt) / (P.months.length - 1)} debtNow={startDebt} debtEnd={juneSame} endMonth={low(lastMonth)} signals={signals} decisions={decisions} />

      <MonthStatus data={data} />

      <Block id="meta" title={`¿Cuánto hay que vender en ${low(focus)}, además de las renovaciones?`} hint="Elige cuántos alumnos renuevan y en cuánto tiempo se termina de pagar la deuda.">
        <div className="grid gap-3 md:grid-cols-2">
          <div><p className="mb-1.5 text-sm font-medium text-gray-800">Renuevan</p>
            <Pills label="Renuevan" value={rate} onChange={setRate} options={scenarios.map((s) => ({ value: s.r, label: `${s.r} %` }))} /></div>
          <div><p className="mb-1.5 text-sm font-medium text-gray-800">Pagar la deuda en</p>
            <Pills label="Meses para pagar la deuda" value={catchUp} onChange={setCatchUp} options={[...new Set([3, 6, 12, goals.catchUpMonths])].sort((a, b) => a - b).map((n) => ({ value: n, label: `${n} meses` }))} /></div>
        </div>
        <div className="mt-4 grid gap-5 md:grid-cols-2">
          <div>
            <Row label={`Pagos de ${low(focus)}`} value={target.obligations} />
            <Row sign="+" label={`Colchón para imprevistos (${goals.margin} %)`} value={target.needed - target.obligations} />
            <Row sign="+" label={`Parte de la deuda (${S(startDebt)} en ${catchUp} meses)`} value={target.catchUp} />
            <Row sign="−" label={`Renovaciones, si renueva el ${rate} %`} value={target.renewals} />
            <Row sign="−" label="Otros ingresos (pases, productos)" value={target.other} />
            <Row strong label="Falta vender" value={extra} />
          </div>
          <div className="rounded-xl bg-gray-50 p-4">
            <p className="text-sm text-gray-600">Venta extra en {low(focus)}</p>
            <p className="text-4xl font-bold text-gray-900">{S(extra)}</p>
            <p className="mt-2 text-[15px] text-gray-800">Son <b>{plural(target.totalClients, "alumno nuevo", "alumnos nuevos")}</b> de {S(P.ticket)} en promedio, contando a los que vuelven.</p>
            <p className="mt-2 text-sm text-gray-700">Solo para que la deuda no crezca bastan {S(target.newSales)}. En los últimos meses se vendió a nuevos {S(P.pace)} por mes, unos {normal} alumnos.</p>
            {even !== null && even < target.totalClients && <p className="mt-2 text-sm text-gray-700"><b>¿Por qué no {even}?</b> Repartido parejo hasta {low(lastMonth)} y sin colchón, son unos {even} por mes. {name(focus)} pide más porque suma el colchón y los nuevos todavía no empiezan a renovar.</p>}
          </div>
        </div>

        <h3 className="mt-6 font-semibold text-gray-900">Los tres escenarios, lado a lado</h3>
        <div className="mt-2 grid gap-3 md:grid-cols-3">
          {scenarios.map((s) => (
            <div key={s.r} className={cn("rounded-xl border p-3", s.r === rate ? "border-[#0f1f3d] ring-1 ring-[#0f1f3d]" : "border-gray-200")}>
              <p className="font-semibold text-gray-900">{s.label} <span className="font-normal text-gray-600">({s.r} %)</span></p>
              <Row label="Para que la deuda no crezca" value={s.min} />
              <Row label={`Pagando la deuda en ${catchUp} meses`} value={s.all} />
              <p className="flex justify-between py-1.5 text-sm text-gray-700">Alumnos nuevos para eso<span className="text-gray-900">{s.clients}</span></p>
              <p className="mt-1 border-t border-gray-200 pt-2 text-sm text-gray-700">Vendiendo lo de siempre, en {low(lastMonth)} {s.june > 0 ? <>se deberían <b className="text-gray-900">{S(s.june)}</b>.</> : <b className="text-gray-900">ya no se debería nada.</b>}</p>
            </div>
          ))}
        </div>
      </Block>

      <Block id="escenarios" title="Prueba tu propio escenario" hint="Mueve las barras y mira qué pasa con la deuda.">
        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
          <div className="space-y-5">
            <Slider label="Alumnos que renuevan" value={sim.rate} text={`${sim.rate} %`} min={30} max={100} step={1} onChange={(n) => setSim({ ...sim, rate: n })} />
            <Slider label="Alumnos nuevos cada mes" value={sim.clients} text={String(sim.clients)} min={0} max={40} step={1} onChange={(n) => setSim({ ...sim, clients: n })} />
            <Slider label="Recorte de gastos al mes" value={sim.cut} text={S(sim.cut)} min={0} max={8000} step={250} onChange={(n) => setSim({ ...sim, cut: n })} />
            <div className="rounded-xl bg-gray-50 p-4 text-[15px] text-gray-800" aria-live="polite">
              {free ? <p>La deuda se termina de pagar en <b>{low(free.month)}</b>.</p> : <p>En {low(lastMonth)} se deberían <b>{S(simDebt)}</b>. Al cerrar {low(month)} serían {S(startDebt)}.</p>}
              <p className="mt-2">{needed === null ? "Con esta renovación no alcanza ni con 80 alumnos nuevos al mes." : <>Para no deber nada en {low(lastMonth)} hacen falta <b>{plural(needed, "alumno nuevo", "alumnos nuevos")} cada mes</b>.</>}</p>
            </div>
          </div>
          <div>
            <p className="text-sm font-medium text-gray-800">Deuda al cerrar cada mes (en miles de soles)</p>
            <div className="mt-2 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chart} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#e5e7eb" />
                  <XAxis dataKey="month" tickLine={false} axisLine={{ stroke: "#d1d5db" }} tick={{ fontSize: 13, fill: "#4b5563" }} />
                  <YAxis width={40} tickLine={false} axisLine={false} tick={{ fontSize: 13, fill: "#4b5563" }} tickFormatter={(v: number) => `${Math.round(v / 1000)}`} />
                  <Tooltip formatter={(v) => S(Number(v))} labelStyle={{ color: "#111827" }} itemStyle={{ color: "#111827" }} />
                  <Legend formatter={(v) => <span className="text-sm text-gray-800">{v}</span>} />
                  <Line isAnimationActive={false} dataKey="Si todo sigue igual" stroke={COLOR.b} strokeWidth={2} strokeDasharray="6 4" dot={{ r: 4, strokeDasharray: "0" }} />
                  <Line isAnimationActive={false} dataKey="Tu escenario" stroke={COLOR.a} strokeWidth={2} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-1 text-sm text-gray-600">“Si todo sigue igual” = renueva el {real} % y entran unos {normal} alumnos nuevos al mes.</p>
          </div>
        </div>
      </Block>

      <p className="px-1 text-[15px] text-gray-800">De {low(closed[0]?.month ?? month)} a {low(closed.at(-1)?.month ?? month)} entraron <b>{inN}</b> alumnos y se fueron <b>{outN}</b>. De los que entraron, <b>{data.stay.still}</b> siguen.</p>
      <Block id="alumnos" title="¿Quiénes entraron y quiénes se fueron?" hint="“Se fue” = terminó su plan, no renovó y no tiene otro vigente. Toca un mes para ver los nombres.">
        <div className="mb-2 flex gap-4 text-sm text-gray-800">
          <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm" style={{ background: COLOR.a }} />Entraron</span>
          <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm" style={{ background: COLOR.b }} />Se fueron</span>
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
                <span className="text-right font-semibold tabular-nums text-gray-900">{net > 0 ? `+${net}` : net < 0 ? `−${-net}` : "0"}<span className="block text-xs font-normal text-gray-600">{net > 0 ? "creció" : net < 0 ? "bajó" : "igual"}</span></span>
              </button>
            )
          })}
        </div>

        <div className="mt-5 space-y-3">
          <Pills label="Mes" value={who} onChange={setWho} options={data.people.map((p) => ({ value: p.month, label: name(p.month) }))} />
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4" role="group" aria-label="Lista">
            {([["gone", "Se fueron"], ["joined", "Entraron"], ["renewed", "Renovaron"], ["due", "Falta que renueven"]] as const).map(([k, label]) => (
              <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)} className={cn("rounded-lg border p-2.5 text-left", tab === k ? "border-[#0f1f3d] ring-1 ring-[#0f1f3d]" : "border-gray-200 hover:bg-gray-50")}>
                <span className="block text-sm text-gray-700">{label}</span>
                <span className="text-xl font-bold text-gray-900">{group[k].length}</span>
                <span className="ml-1.5 text-sm tabular-nums text-gray-600">{S(sum(group[k].map((p) => p.amount)))}</span>
              </button>
            ))}
          </div>
          <People list={group[tab]} tab={tab} />
          {tab === "due" && group.due.length > 0 && <p className="text-sm text-gray-700">Lo más probable es cobrar {S(sum(group.due.map((p) => (p.amount * p.chance) / 100)))} de {S(sum(group.due.map((p) => p.amount)))}. <PanelLink hide className="font-medium underline" href="/finances/renovaciones">Anotar qué dijo cada uno</PanelLink></p>}
        </div>
      </Block>

      <Block id="dinero" title="¿Alcanzó lo que entró cada mes?" hint="La barra es lo que entró. La línea negra es lo que había que pagar.">
        <div className="mb-3 flex flex-wrap gap-4 text-sm text-gray-800">
          {([["Alumnos nuevos", COLOR.a], ["Renovaciones", COLOR.c], ["Otros", COLOR.d]] as const).map(([l, c]) => <span key={l} className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm" style={{ background: c }} />{l}</span>)}
        </div>
        <div className="space-y-4">
          {history.map((h) => (
            <div key={h.month}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                <span className="font-medium text-gray-900">{name(h.month)}{h.current && " (hasta hoy)"}</span>
                <span className="tabular-nums text-gray-700">Entró <b className="text-gray-900">{S(h.income)}</b>{h.obligations !== null && <> · había que pagar {S(h.obligations)} · <b className={h.result! < 0 ? "text-red-700" : "text-gray-900"}>{h.result! >= 0 ? "sobró" : h.current ? "falta" : "faltó"} {S(Math.abs(h.result!))}</b></>}</span>
              </div>
              <div className="relative mt-1 flex h-5 gap-0.5">
                {([["Alumnos nuevos", h.newPen, COLOR.a], ["Renovaciones", h.renewalIncome, COLOR.c], ["Otros", h.other, COLOR.d]] as const).map(([l, v, c]) => <i key={l} title={`${l}: ${S(v)}`} className="h-full rounded-sm" style={{ width: `${(v / maxMoney) * 99}%`, background: c }} />)}
                {h.obligations !== null && <i title={`Había que pagar ${S(h.obligations)}`} className="absolute -top-1 -bottom-1 w-0.5 bg-gray-900" style={{ left: `${(h.obligations / maxMoney) * 99}%` }} />}
              </div>
              <p className="mt-1 text-xs text-gray-600">Nuevos {S(h.newPen)} · Renovaciones {S(h.renewalIncome)} · Otros {S(h.other)}</p>
            </div>
          ))}
        </div>
        {history.some((h) => h.obligations === null) && <p className="mt-3 text-sm text-gray-600">En {history.filter((h) => h.obligations === null).map((h) => low(h.month)).join(" y ")} no están cargados todos los pagos, por eso no se compara.</p>}
      </Block>

      <div id="deuda" className="grid scroll-mt-20 gap-4 lg:grid-cols-2">
        <Block title="¿Qué se debe hoy?" hint={`${S(P.owedNow)} en total: ${S(P.arrears)} de meses anteriores y ${S(P.owedNow - P.arrears)} de ${low(month)}.`}>
          <HBars rows={[...data.owed.slice(0, 8).map((o) => ({ label: o.concept, hint: o.months.map(short).join(", "), pen: o.pen })), ...(data.owed.length > 8 ? [{ label: `Otros ${data.owed.length - 8} pagos`, pen: sum(data.owed.slice(8).map((o) => o.pen)) }] : [])]} />
          <PanelLink hide href="/finances/obligaciones" className="mt-4 inline-block text-sm font-medium text-gray-900 underline">Marcar lo que ya se pagó</PanelLink>
        </Block>
        <Block title="¿En qué se va el dinero?" hint={`Los ${S(monthCost)} de ${low(focus)}, por tipo de gasto.`}>
          <HBars rows={data.costs.map((c) => ({ label: c.label, hint: `${Math.round((c.pen / Math.max(1, monthCost)) * 100)} %`, pen: c.pen }))} />
        </Block>
      </div>

      <Block id="pruebas" title="¿Funcionan las clases de prueba?" hint={`Últimos 90 días, desde el ${dm(data.trialsFrom)}. Solo las registradas en la app.`}>
        <div className="grid grid-cols-3 gap-3">
          <Tile label="Agendadas" value={String(T.booked)} hint={T.unmarked ? `${T.unmarked} sin marcar` : "Todas marcadas"} />
          <Tile label="Asistieron" value={String(T.attended)} hint={`${T.noShow} no vinieron`} />
          <Tile label="Se inscribieron" value={String(T.won)} hint={T.conversion === null ? "Sin datos" : `${T.conversion} % de las que asistieron`} />
        </div>
      </Block>

      <details className="rounded-xl border border-gray-200 bg-white p-4 text-[15px] text-gray-800">
        <summary className="cursor-pointer font-semibold text-gray-900">Cómo se calculan estos números</summary>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          <li><b>Deuda por cubrir hoy:</b> todo lo “Pendiente” en Obligaciones, de este mes y anteriores, menos lo que hay en la cuenta.</li>
          <li><b>Deuda al cerrar {low(month)} ({S(startDebt)}):</b> la de hoy menos lo que probablemente todavía entre este mes.</li>
          <li><b>Renovación:</b> de los planes que vencieron hace 30 a 120 días ({data.settledCount}), cuántos renovaron. Los más recientes no se cuentan porque todavía pueden pagar.</li>
          <li><b>“Si todo sigue igual”:</b> renueva el {real} %, se vende a nuevos {S(P.pace)} al mes y entran {S(P.otherAvg)} por pases y productos.</li>
          <li><b>Colchón:</b> {goals.margin} % extra sobre los pagos, para impuestos de lo que se venda e imprevistos. Solo está en la meta de venta.</li>
          <li><b>Proyecciones:</b> son estimaciones. Los pagos de los próximos meses son los que están cargados en Obligaciones.</li>
        </ul>
      </details>
    </div>
    </PanelEmbedded>
  )
}
