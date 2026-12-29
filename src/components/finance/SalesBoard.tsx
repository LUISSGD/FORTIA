"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { Btn, Field, Input, Modal, api } from "@/components/coaching/kit"
import { trainerStyle } from "@/lib/trainers"
import { projectTargets, type MonthTarget, type SalesGoals } from "@/lib/finance/sales-rules"
import type { SalesBoardData } from "@/lib/finance/sales-goals"
import { CAPTURE_DAYS, captureLabel } from "@/lib/coaching/trial-capture"

// Objetivos de ventas: la meta del mes en soles, alumnos y clases de prueba, y por qué existe (lo que hay que pagar y quién no renovó).

const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Setiembre", "Octubre", "Noviembre", "Diciembre"]
const name = (ym: string) => MONTHS[Number(ym.slice(5, 7)) - 1]
const S = (n: number) => `${n < 0 ? "−" : ""}S/ ${Math.abs(Math.round(n)).toLocaleString("es-PE")}`
const dm = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`
const weeksIn = (ym: string) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate() / 7
const card = "rounded-xl border border-gray-200 bg-white p-3 md:p-4"

function Progress({ label, done, goal, money }: { label: string; done: number; goal: number; money?: boolean }) {
  const f = money ? S : (n: number) => String(n)
  const pct = goal > 0 ? Math.min(100, (done / goal) * 100) : 100
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="text-gray-600">{label}</span>
        <span className="tabular-nums"><b className="text-gray-900">{f(done)}</b> <span className="text-gray-500">de {f(goal)}</span></span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-gray-100"><div className={cn("h-full rounded-full", pct >= 100 ? "bg-emerald-600" : pct >= 60 ? "bg-amber-500" : "bg-red-500")} style={{ width: `${pct}%` }} /></div>
      <p className="mt-0.5 text-xs text-gray-500">{done >= goal ? "Meta cumplida" : `Faltan ${f(goal - done)}`}</p>
    </div>
  )
}

export default function SalesBoard({ data, isAdmin, canOpenClients }: { data: SalesBoardData; isAdmin: boolean; canOpenClients: boolean }) {
  const { goals, history, realRate, base, trials, projection: p } = data
  const [month, setMonth] = useState(data.focus)
  const [scenario, setScenario] = useState<"real" | "goal" | "all">("goal")
  const [editing, setEditing] = useState(false)
  const real = useMemo(() => projectTargets(p, realRate / 100), [p, realRate])
  const better = useMemo(() => projectTargets(p, goals.retention / 100), [p, goals.retention])
  // Tope: si renovaran todos. Sirve para comparar, no para planear
  const everyone = useMemo(() => projectTargets(p, 1), [p])
  const rows = { real, goal: better, all: everyone }[scenario]
  const t = rows.find((r) => r.month === month)!
  const tReal = real.find((r) => r.month === month)!, tBetter = better.find((r) => r.month === month)!
  const now = month === data.month
  // Cierre de diciembre: ya no se espera que entre nadie nuevo, solo se cobra
  const closing = now && data.focus !== data.month
  const focus = month === data.focus
  const cur = history.at(-1)!
  // Un ex alumno que vuelve también cuenta como alumno nuevo
  const sold = { pen: cur.newPen + cur.backPen, clients: cur.newClients + cur.backClients }
  const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate()
  const daysLeft = now ? lastDay - Number(data.today.slice(8, 10)) + 1 : lastDay
  const weeks = Math.max(1, daysLeft / 7)
  const bookLeft = Math.max(0, t.trialsToBook - (now ? cur.trials.booked : 0))
  const closed = history.filter((h) => !h.current)
  const lostN = closed.slice(-3).reduce((s, h) => s + h.lost, 0), lostPen = closed.slice(-3).reduce((s, h) => s + h.lostPen, 0)
  const newPen = closed.slice(-3).reduce((s, h) => s + h.newPen, 0), newN = closed.slice(-3).reduce((s, h) => s + h.newClients, 0)
  const usual = closed.slice(-4).map((h) => h.newClients)
  const breakEven = Math.ceil(Math.max(0, t.needed - p.otherAvg) / Math.max(1, base.perClient))
  const end = real.at(-1)!
  const conv = trials.recent

  // Al equipo no se le manda la meta con el 100 %: sería una meta demasiado baja
  // En el cierre de diciembre se manda la meta del mes que se está trabajando (enero)
  const goalMonth = closing ? data.focus : month
  const m = (scenario === "all" ? better : rows).find((r) => r.month === goalMonth)!
  const mReal = real.find((r) => r.month === goalMonth)!, mBetter = better.find((r) => r.month === goalMonth)!
  const message = [
    `*FORTIA · META DE ${name(goalMonth).toUpperCase()}*`, "",
    `Hay que pagar: ${S(m.obligations)}`,
    `Va a entrar por renovaciones y otros: ${S(m.renewals + m.other)}`,
    `*Falta vender: ${S(m.newSales)}*`, "",
    ...(now && !closing ? [`Vendido hasta hoy: ${S(sold.pen)} (${sold.clients} alumnos nuevos)`, ""] : []),
    "*Qué tenemos que lograr:*",
    `- ${m.newClients} alumnos nuevos (${S(m.newSales)}), contando a los que vuelven`,
    `- ${m.trials} clases de prueba dadas (agendar ${m.trialsToBook}, porque algunos faltan)`,
    `- Vender ${goals.conversion} de cada 100 clases de prueba`,
    `- Que renueven ${goals.retention} de cada 100 alumnos (hoy: ${realRate})`, "",
    `En los últimos 3 meses no renovaron ${lostN} alumnos: ${S(lostPen)}.`,
    ...(scenario === "real" && mReal.newClients > mBetter.newClients ? [`Si llegamos a ${goals.retention}% de renovación, bastan ${mBetter.newClients} alumnos nuevos en vez de ${mReal.newClients}.`] : []),
  ].join("\n")

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Objetivos de ventas</h1>
          <p className="text-sm text-gray-500">Cuánto hay que vender cada mes para pagar todo sin generar deuda.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer" className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700">Enviar meta por WhatsApp</a>
          {isAdmin && <Btn size="sm" variant="outline" onClick={() => setEditing(true)}>Cambiar metas</Btn>}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Mes">
        {rows.map((r) => (
          <button key={r.month} type="button" role="tab" aria-selected={r.month === month} onClick={() => setMonth(r.month)} className={cn("rounded-full px-3 py-1.5 text-xs font-medium", r.month === month ? "bg-gray-900 text-white" : "bg-white text-gray-600 ring-1 ring-gray-200")}>{r.month === data.month ? `${name(r.month)} (${data.focus !== data.month ? "cierre" : "este mes"})` : name(r.month)}</button>
        ))}
      </div>

      {closing && <MonthClose data={data} t={tReal} />}

      {/* La meta */}
      {!closing && <section className="rounded-xl border border-gray-900 bg-white p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-gray-600">Meta de {name(month).toLowerCase()}: vender a alumnos nuevos</p>
            <p className="text-3xl font-bold tabular-nums text-gray-900">{S(t.newSales)}</p>
            {t.catchUp > 0 && <p className="text-sm text-gray-700">Es el mínimo para no deber más. Para bajar la deuda: <b>{S(t.newSales + t.catchUp)}</b> ({t.totalClients} alumnos nuevos).</p>}
          </div>
          <div className="flex flex-wrap rounded-lg bg-gray-100 p-1 text-xs" role="group" aria-label="Con qué renovación se calcula">
            {([["real", `Si renueva ${realRate}% (como hoy)`], ["goal", `Si renueva ${goals.retention}% (meta)`], ["all", "Si renuevan todos"]] as const).map(([g, label]) => (
              <button key={g} type="button" aria-pressed={scenario === g} onClick={() => setScenario(g)} className={cn("rounded-md px-2 py-1.5", scenario === g ? "bg-white font-semibold text-gray-900 shadow-sm" : "text-gray-600")}>{label}</button>
            ))}
          </div>
        </div>
        {scenario === "all" && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Es el máximo posible, para comparar: hoy renuevan {realRate} de cada 100. {t.newSales > 0 ? <>Aunque renovaran todos, habría que vender <b>{S(t.newSales)}</b> a alumnos nuevos{now && sold.pen > 0 ? ` (ya van ${S(sold.pen)})` : ""}.</> : "Con todos renovando, alcanzaría para pagar el mes sin vender a alumnos nuevos."}</p>}
        <dl className="mt-3 divide-y divide-gray-100 text-sm">
          {[
            [`Hay que pagar en ${name(month).toLowerCase()}`, S(t.obligations)],
            [`Colchón de ${goals.margin}% (impuestos de lo vendido e imprevistos)`, `+ ${S(t.needed - t.obligations)}`],
            [now ? "Renovaciones: ya cobradas y por cobrar" : scenario === "real" ? "Renovaciones que de verdad se esperan" : scenario === "goal" ? `Renovaciones si se llega al ${goals.retention}%` : "Renovaciones si renuevan todos", `− ${S(t.renewals)}`],
            ["Pases de día, productos y nutrición", `− ${S(t.other)}`],
          ].map(([k, v]) => <div key={k} className="flex justify-between gap-3 py-1.5"><dt className="text-gray-600">{k}</dt><dd className="shrink-0 tabular-nums text-gray-900">{v}</dd></div>)}
          <div className="flex justify-between gap-3 py-1.5 font-bold"><dt>{t.catchUp > 0 ? "Vender para que la deuda no crezca" : "Falta vender"}</dt><dd className="shrink-0 tabular-nums">{S(t.newSales)}</dd></div>
          {t.catchUp > 0 && <>
            <div className="flex justify-between gap-3 py-1.5"><dt className="text-gray-600">Parte de lo atrasado, para pagarlo en {goals.catchUpMonths} meses</dt><dd className="shrink-0 tabular-nums text-gray-900">+ {S(t.catchUp)}</dd></div>
            <div className="flex justify-between gap-3 py-1.5 font-bold"><dt>Vender para además bajar la deuda</dt><dd className="shrink-0 tabular-nums">{S(t.newSales + t.catchUp)}</dd></div>
          </>}
        </dl>

        {now ? (
          <div className="mt-3 grid gap-4 md:grid-cols-3">
            <Progress label="Venta nueva" done={sold.pen} goal={t.newSales} money />
            <Progress label="Alumnos nuevos" done={sold.clients} goal={t.newClients} />
            <Progress label="Clases de prueba dadas" done={cur.trials.attended} goal={t.trials} />
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            {[[t.newClients, "alumnos nuevos"], [t.trials, "clases de prueba dadas"], [t.trialsToBook, "por agendar (algunos faltan)"]].map(([n, l]) => (
              <div key={l} className="rounded-lg bg-gray-50 p-2"><p className="text-2xl font-bold tabular-nums text-gray-900">{n}</p><p className="text-xs leading-tight text-gray-600">{l}</p></div>
            ))}
          </div>
        )}
        <p className="mt-3 text-sm text-gray-700">
          {now && daysLeft <= 14 && bookLeft / weeks > 25 ? <>Quedan {daysLeft} días: todo lo que se venda cuenta, pero esta meta ya no se alcanza solo con clases de prueba. Cobren los <b>{cur.pending} vencimientos pendientes ({S(cur.pendingPen)})</b> y agenden desde hoy las pruebas de {name(rows[1].month).toLowerCase()}: hacen falta <b>{Math.ceil(rows[1].trialsToBook / weeksIn(rows[1].month))} por semana</b>.</> : bookLeft > 0 ? <>Hay que agendar <b>{Math.ceil(bookLeft / weeks)} clases de prueba por semana</b>{now ? ` en los ${daysLeft} días que quedan` : ""}. Cada alumno nuevo paga en promedio {S(p.ticket)} al entrar.</> : "Ya están agendadas las clases de prueba necesarias."}
        </p>
      </section>}

      {focus && <Sources data={data} t={t} retention={scenario === "real" ? realRate : scenario === "goal" ? goals.retention : 100} usual={usual} />}

      {/* Los tres objetivos */}
      <section className="grid gap-2 md:grid-cols-3">
        {[
          { title: "Retención: que renueven", real: `${realRate}%`, goal: `${goals.retention}%`, ok: realRate >= goals.retention, note: !closing && tReal.newClients > tBetter.newClients ? `Llegar a la meta equivale a ${tReal.newClients - tBetter.newClients} alumnos nuevos menos por conseguir en ${name(month).toLowerCase()}.` : "Es lo que más baja la meta de venta." },
          { title: "Conversión de clases de prueba", real: conv.conversion === null ? "Sin datos" : `${conv.conversion}%`, goal: `${goals.conversion}%`, ok: (conv.conversion ?? 0) >= goals.conversion, note: `${conv.won} vendidas de ${conv.attended} dadas en 90 días.${conv.attended < 20 ? " Todavía son pocas para confiar en el dato." : ""}` },
          { title: "Alumnos que pagan", real: String(base.clients), goal: String(breakEven), ok: base.clients >= breakEven, note: `Con ${breakEven} alumnos pagando ${S(base.perClient)} al mes en promedio, FORTIA se sostiene.` },
        ].map((k) => (
          <div key={k.title} className={card}>
            <p className="text-sm font-semibold text-gray-700">{k.title}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums"><span className={k.ok ? "text-emerald-700" : "text-red-700"}>{k.real}</span> <span className="text-sm font-normal text-gray-500">meta {k.goal}</span></p>
            <p className="mt-1 text-xs text-gray-600">{k.note}</p>
          </div>
        ))}
      </section>

      <Capture data={data} isAdmin={isAdmin} />

      {/* Los que se van y los que entran */}
      <section className={card}>
        <h2 className="font-bold text-gray-900">¿Los alumnos nuevos reemplazan a los que no renuevan?</h2>
        <p className="mt-1 text-sm text-gray-700">En los últimos 3 meses completos no renovaron <b>{lostN} alumnos ({S(lostPen)})</b> y entraron <b>{newN} nuevos ({S(newPen)})</b>. {newPen >= lostPen ? "En dinero apenas se compensa: lo que se vende solo tapa lo que se pierde, no alcanza para crecer." : `No se compensa: quedan ${S(lostPen - newPen)} sin reemplazar.`}</p>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead><tr className="text-right text-xs text-gray-500 [&>th]:py-1 [&>th]:font-medium"><th className="text-left">Mes</th><th>Vencían</th><th>Renovaron</th><th>No renovaron</th><th>Se perdió</th><th>Nuevos</th><th>Entró de nuevos</th><th>Diferencia</th></tr></thead>
            <tbody className="divide-y divide-gray-100">
              {history.map((h) => (
                <tr key={h.month} className="text-right tabular-nums [&>td]:py-1.5">
                  <td className="text-left">{name(h.month)}{h.current && <span className="text-xs text-gray-500"> (va)</span>}</td>
                  <td>{h.due}</td><td>{h.renewed}{h.rate !== null && <span className="text-xs text-gray-500"> {h.rate}%</span>}</td>
                  <td className="font-semibold text-red-700">{h.lost}{h.pending > 0 && <span className="text-xs font-normal text-amber-700"> +{h.pending}?</span>}</td>
                  <td>{S(h.lostPen)}</td><td className="font-semibold text-emerald-700">{h.newClients}</td><td>{S(h.newPen)}</td>
                  <td className={cn("font-semibold", h.newPen >= h.lostPen ? "text-emerald-700" : "text-red-700")}>{S(h.newPen - h.lostPen)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-1 text-xs text-gray-500">Se cuenta en el mes en que vencía el plan. “+N?” = todavía puede renovar. “No renovó” = pasaron 30 días, está en stand-by o se marcó así.</p>
      </section>

      {/* Efecto en la caja */}
      <section className={card}>
        <h2 className="font-bold text-gray-900">Qué le hace esto a la caja</h2>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead><tr className="text-right text-xs text-gray-500 [&>th]:py-1 [&>th]:font-medium"><th className="text-left">Mes</th><th>Se esperaba de renovaciones</th><th>De eso se cobró</th><th>Entró en total</th><th>Había que pagar</th><th>Resultado</th></tr></thead>
            <tbody className="divide-y divide-gray-100">
              {history.map((h) => (
                <tr key={h.month} className="text-right tabular-nums [&>td]:py-1.5">
                  <td className="text-left">{name(h.month)}{h.current && <span className="text-xs text-gray-500"> (va)</span>}</td>
                  <td>{S(h.duePen)}</td><td>{S(h.renewedPen)}</td><td>{S(h.income)}</td><td>{h.obligations === null ? "Sin cargar" : S(h.obligations)}</td>
                  <td className={cn("font-semibold", h.result === null ? "text-gray-500" : h.result >= 0 ? "text-emerald-700" : "text-red-700")}>{h.result === null ? "—" : S(h.result)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-gray-700">{data.cash ? <>Hoy falta pagar <b>{S(p.owedNow)}</b> ({S(p.arrears)} son de meses pasados) y en la cuenta hay <b>{S(data.cash.pen)}</b> (dato del {dm(data.cash.date)}). </> : <>Hoy hay <b>{S(p.arrears)}</b> de meses pasados sin pagar. </>}Si se sigue vendiendo {S(p.pace)} al mes a alumnos nuevos y renueva el {realRate}%, en {name(end.month).toLowerCase()} la deuda sería de <b className="text-red-700">{S(end.paceDebt)}</b>.</p>
      </section>

      {/* Metas hasta junio */}
      <section className={card}>
        <h2 className="font-bold text-gray-900">Metas mes a mes</h2>
        <p className="text-xs text-gray-600">Renovando el {{ real: realRate, goal: goals.retention, all: 100 }[scenario]}%. “Mínimo” cubre solo ese mes: la deuda se queda igual. “Con lo atrasado” además la paga en {goals.catchUpMonths} meses. Lo que no se cumpla un mes se suma a la deuda.</p>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr className="text-right align-bottom text-xs text-gray-500 [&>th]:px-1 [&>th]:py-1 [&>th]:font-medium"><th className="text-left">Mes</th><th>Hay que pagar</th><th>Renovaciones</th><th>Vender: mínimo</th><th>Vender: con lo atrasado</th><th>Alumnos nuevos</th><th>Deuda si se cumple</th><th>Deuda si no cambia nada</th></tr></thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map((r) => (
                <tr key={r.month} className={cn("text-right tabular-nums [&>td]:whitespace-nowrap [&>td]:px-1 [&>td]:py-1.5", r.month === month && "bg-gray-50")}>
                  <td className="text-left">{name(r.month)}</td><td>{S(r.obligations)}</td><td>{S(r.month === data.month && data.focus !== data.month ? real[0].renewals : r.renewals)}</td>
                  {r.month === data.month && data.focus !== data.month ? <td colSpan={3} className="text-gray-600">Cierre: solo cobrar</td> : <><td>{S(r.newSales)}</td><td className="font-bold">{S(r.newSales + r.catchUp)}</td><td>{r.totalClients}</td></>}
                  <td className="text-emerald-700">{S(r.goalDebt)}</td>
                  <td className="text-red-700">{S(real.find((x) => x.month === r.month)!.paceDebt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h3 className="mt-4 text-sm font-semibold text-gray-900">Qué incluye la deuda al cerrar {name(data.month).toLowerCase()}</h3>
        <dl className="mt-1 max-w-xl divide-y divide-gray-100 text-sm">
          {[
            [`Atrasado de meses anteriores (${data.arrearsByMonth.map((a) => `${name(a.month).toLowerCase()} ${S(a.pen)}`).join(", ") || "nada"})`, S(p.arrears)],
            [`Falta pagar de ${name(data.month).toLowerCase()}`, `+ ${S(p.owedNow - p.arrears)}`],
            ...(data.cash ? [[`Hay en la cuenta (${dm(data.cash.date)})`, `− ${S(data.cash.pen)}`], ["Lo más probable que todavía entre este mes", `− ${S(real[0].paceIncome - cur.income)}`]] : []),
          ].map(([k, v]) => <div key={k} className="flex justify-between gap-3 py-1.5"><dt className="text-gray-600">{k}</dt><dd className="shrink-0 tabular-nums text-gray-900">{v}</dd></div>)}
          <div className="flex justify-between gap-3 py-1.5 font-bold"><dt>Deuda al cerrar {name(data.month).toLowerCase()}</dt><dd className="shrink-0 tabular-nums text-red-700">{S(real[0].paceDebt)}</dd></div>
        </dl>
      </section>

      <div className="grid items-start gap-4 md:grid-cols-2">
        <section className={card}>
          <h2 className="font-bold text-gray-900">A quién recuperar · {data.lost.length}</h2>
          <p className="text-xs text-gray-500">No renovaron o vencieron sin pagar en los últimos 4 meses: {S(data.lost.reduce((s, c) => s + c.amount, 0))}. Ya conocen el gimnasio: es más fácil que conseguir uno nuevo.</p>
          <ul className="mt-2 max-h-96 divide-y divide-gray-100 overflow-y-auto">
            {data.lost.map((c, i) => (
              <li key={i} className="flex items-start justify-between gap-2 py-2 text-sm">
                <div className="min-w-0">
                  {canOpenClients ? <Link href={isAdmin ? `/coaching/clients/${c.clientId}?tab=membership` : `/clients/${c.clientId}`} className="font-medium text-gray-900 underline decoration-gray-300 underline-offset-2">{c.name}</Link> : <span className="font-medium">{c.name}</span>}
                  <p className="text-xs text-gray-600"><span className={trainerStyle(c.trainer).text}>{c.trainer}</span> · {c.overdue ? <b className="text-red-700">venció el {dm(c.end)}, sin pagar</b> : `venció el ${dm(c.end)}`}</p>
                </div>
                <span className="shrink-0 tabular-nums">{S(c.amount)}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className={card}>
          <h2 className="font-bold text-gray-900">Clases de prueba (90 días)</h2>
          <dl className="mt-2 divide-y divide-gray-100 text-sm">
            {[["Agendadas", conv.booked], ["Asistieron", conv.attended], ["No asistieron", conv.noShow], ["Se vendieron", conv.won], ["Por venir", conv.upcoming]].map(([k, v]) => <div key={k} className="flex justify-between py-1.5"><dt className="text-gray-600">{k}</dt><dd className="font-semibold tabular-nums">{v}</dd></div>)}
          </dl>
          <p className="mt-2 text-xs text-gray-600">De cada 100 agendadas asisten {trials.showUp}. Por eso hay que agendar más de las que se quieren dar.</p>
          {trials.reasons.length > 0 && <p className="mt-2 text-xs text-gray-600">Por qué no se inscribieron: {trials.reasons.map(([r, n]) => `${r.toLowerCase()} (${n})`).join(", ")}.</p>}
          {trials.unmarked.length > 0 && <div className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900"><b>{trials.unmarked.length} sin marcar.</b> Falta poner en la agenda si asistieron: {trials.unmarked.map((u) => `${u.name} (${dm(u.date)})`).join(", ")}.</div>}
        </section>
      </div>

      <details className={cn(card, "text-sm text-gray-700")}>
        <summary className="cursor-pointer font-semibold">Cómo se calcula</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Lo que hay que pagar sale de Obligaciones. Los meses que vienen son una proyección.</li>
          <li>Las renovaciones no se cuentan completas: se usa el {realRate}% que de verdad renovó ({data.settledCount} vencimientos de hace 1 a 4 meses).</li>
          <li>Un alumno es nuevo el mes en que paga un plan por primera vez.</li>
          <li>Cada alumno nuevo paga {S(p.ticket)} al entrar: promedio de los últimos 4 meses. Vender planes trimestrales sube ese número y baja los alumnos que hacen falta.</li>
          <li>La venta normal de otros ingresos es {S(p.otherAvg)} al mes.</li>
        </ul>
      </details>
      {editing && <GoalsModal goals={goals} onClose={() => setEditing(false)} />}
    </div>
  )
}

/** Captación de clases de prueba: cuántos se inscriben dentro del plazo, por mes y por entrenador, y a quién falta cerrar. */
function Capture({ data, isAdmin }: { data: SalesBoardData; isAdmin: boolean }) {
  const { capture: c, goals, today } = data
  const p = (n: number | null) => (n === null ? "–" : `${n} %`)
  const overdue = c.toClose.filter((t) => t.overdue).length
  const tiles = [
    { label: `Se inscriben en ${CAPTURE_DAYS} días`, value: p(c.rate), hint: c.decided ? `${c.onTime} de ${c.decided} clases · meta ${goals.conversion} %` : "Todavía sin clases con el plazo cumplido", tone: c.rate === null ? "" : c.rate >= goals.conversion ? "text-emerald-700" : "text-red-700" },
    { label: "Se inscriben en total", value: p(c.total), hint: `${c.won} de ${c.attended} clases, con las que tardaron más`, tone: "" },
    { label: "Tardan en inscribirse", value: c.avgDays === null ? "–" : `${c.avgDays} ${c.avgDays === 1 ? "día" : "días"}`, hint: "Promedio, de la clase al primer pago", tone: "" },
    { label: "Con el plazo vencido", value: String(overdue), hint: `Sin cerrar. En plazo: ${c.toClose.length - overdue}`, tone: overdue ? "text-red-700" : "" },
  ]
  const groups = [
    { title: "Mes", rows: c.byMonth.map((r) => ({ ...r, label: `${name(r.label)} ${r.label.slice(0, 4)}` })) },
    { title: "Entrenador", rows: c.byTrainer },
  ]
  return (
    <section id="captacion" className={cn(card, "scroll-mt-20")}>
      <h2 className="font-bold text-gray-900">Captación de clases de prueba</h2>
      <p className="text-sm text-gray-600">Plazo: {CAPTURE_DAYS} días desde la clase para que pague su plan. Clases dadas en los últimos 90 días.</p>
      <dl className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {tiles.map((k) => (
          <div key={k.label} className="rounded-lg bg-gray-50 p-3">
            <dt className="text-sm text-gray-700">{k.label}</dt>
            <dd className={cn("text-2xl font-bold tabular-nums", k.tone || "text-gray-900")}>{k.value}</dd>
            <dd className="text-xs text-gray-600">{k.hint}</dd>
          </div>
        ))}
      </dl>
      {c.attended > 0 && c.attended < 20 && <p className="mt-2 text-xs text-gray-600">Son {c.attended} clases: todavía son pocas para sacar conclusiones, sobre todo por entrenador.</p>}
      {c.toClose.length > 0 && (
        <div className="mt-4">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-sm font-semibold text-gray-900">Falta cerrar · {c.toClose.length}</h3>
            {isAdmin && <Link href="/coaching/interesados" className="shrink-0 text-sm font-medium text-orange-700 hover:underline">Escribirles en Interesados →</Link>}
          </div>
          <ul className="mt-1 divide-y divide-gray-100">
            {c.toClose.map((t) => (
              <li key={`${t.name}-${t.date}`} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2 text-sm">
                <span className="text-gray-900"><b className="font-medium">{t.name}</b> <span className="text-xs text-gray-600">vino el {dm(t.date)}{t.trainer ? ` con ${t.trainer}` : ""}</span></span>
                <span className={cn("text-xs font-semibold", t.overdue ? "text-red-700" : "text-amber-800")}>{captureLabel(t.date, today)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {c.unpaid.length > 0 && <p className="mt-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-900"><b>Marcados como inscritos, sin pago registrado:</b> {c.unpaid.map((t) => `${t.name} (${dm(t.date)})`).join(", ")}. Hasta registrar el pago no cuentan como captados en plazo.</p>}
      {c.attended > 0 && (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {groups.map((g) => (
            <table key={g.title} className="w-full self-start text-sm">
              <thead><tr className="border-b border-gray-300 text-xs text-gray-600"><th scope="col" className="py-1.5 text-left font-medium">{g.title}</th><th scope="col" className="px-1 text-right font-medium">Vinieron</th><th scope="col" className="px-1 text-right font-medium">En {CAPTURE_DAYS} días</th><th scope="col" className="pl-1 text-right font-medium">En total</th></tr></thead>
              <tbody>{g.rows.map((r) => (
                <tr key={r.label} className="border-b border-gray-100">
                  <th scope="row" className="py-1.5 text-left font-medium text-gray-900">{r.label}</th>
                  <td className="px-1 text-right tabular-nums">{r.attended}</td>
                  <td className="px-1 text-right tabular-nums">{r.onTime} <span className="text-gray-600">({p(r.rate)})</span></td>
                  <td className="pl-1 text-right tabular-nums">{r.won} <span className="text-gray-600">({p(r.total)})</span></td>
                </tr>
              ))}</tbody>
            </table>
          ))}
        </div>
      )}
      <p className="mt-3 text-xs text-gray-600">Solo cuentan las clases marcadas como “Asistió”. Las que siguen dentro de los {CAPTURE_DAYS} días entran al porcentaje cuando se inscriben o vence el plazo.</p>
    </section>
  )
}

/** Cierre de diciembre: cuánto falta cobrar y con cuánto se llega a fin de mes. */
function MonthClose({ data, t }: { data: SalesBoardData; t: MonthTarget }) {
  const cur = data.history.at(-1)!
  return (
    <section className="rounded-xl border border-gray-900 bg-white p-4">
      <p className="text-sm font-semibold text-gray-600">Cierre de {name(data.month).toLowerCase()}: falta cobrar de renovaciones</p>
      <p className="text-3xl font-bold tabular-nums text-gray-900">{S(cur.pendingPen)}</p>
      <p className="mt-1 text-sm text-gray-700">Por los feriados ya no se cuenta con alumnos nuevos. Lo que queda del mes es para cobrar los <b>{cur.pending} vencimientos pendientes</b> y dejar agendado {name(data.focus).toLowerCase()}.</p>
      <dl className="mt-3 divide-y divide-gray-100 text-sm">
        {[
          ["Ya entró este mes", S(cur.income)],
          ["Lo más probable que todavía entre", `+ ${S(t.paceIncome - cur.income)}`],
          ["Hay que pagar", `− ${S(t.obligations)}`],
        ].map(([k, v]) => <div key={k} className="flex justify-between gap-3 py-1.5"><dt className="text-gray-600">{k}</dt><dd className="shrink-0 tabular-nums text-gray-900">{v}</dd></div>)}
        <div className="flex justify-between gap-3 py-1.5 font-bold"><dt>{t.paceResult < 0 ? "Faltaría para cubrir el mes" : "Sobraría"}</dt><dd className={cn("tabular-nums", t.paceResult < 0 && "text-red-700")}>{S(Math.abs(t.paceResult))}</dd></div>
      </dl>
      <Link href="/finances/renovaciones" className="mt-3 inline-block text-sm font-medium text-orange-700 hover:underline">Ver a quién cobrar →</Link>
    </section>
  )
}

/** De dónde sale la meta: primero los que ya están y después los nuevos (un ex alumno que vuelve cuenta como nuevo). */
function Sources({ data, t, retention, usual }: { data: SalesBoardData; t: MonthTarget; retention: number; usual: number[] }) {
  const { pool, trials, due, goals } = data
  const list = (xs: { name: string; date: string }[]) => xs.map((x) => `${x.name} (${dm(x.date)})`).join(", ")
  const toClose = trials.undecided.length + trials.noShow.length + trials.unmarked.length
  const top = Math.max(...usual), low = Math.min(...usual)
  const steps = [
    { title: "Que renueven los que ya están", amount: t.renewals, goal: `${Math.ceil((due.count * retention) / 100)} de ${due.count} planes que vencen`, note: "Incluye también lo que se cobre de planes ya vencidos y de quienes renueven cada mes. Habla con ellos 10 días antes: salen en Hoy." },
    { title: "Que entren alumnos nuevos", amount: t.newSales, goal: `${t.newClients} alumnos`, note: `${t.trials} clases de prueba dadas y vender ${goals.conversion} de cada 100. Para eso hay que agendar ${t.trialsToBook}, unas ${Math.ceil(t.trialsToBook / weeksIn(t.month))} por semana.${pool ? ` También cuentan los ex alumnos que vuelvan: ${pool} no renovaron en los últimos 4 meses.` : ""}` },
  ]
  return (
    <section className={card}>
      <h2 className="font-bold text-gray-900">De dónde sale la meta de {name(t.month).toLowerCase()}</h2>
      <ol className="mt-2 divide-y divide-gray-100">
        {steps.map((s, i) => (
          <li key={s.title} className="flex items-start justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-gray-900">{i + 1}. {s.title}</p>
              <p className="text-xs text-gray-600">{s.note}</p>
            </div>
            <div className="shrink-0 text-right"><p className="text-sm font-bold tabular-nums text-gray-900">{S(s.amount)}</p><p className="text-xs text-gray-600">{s.goal}</p></div>
          </li>
        ))}
      </ol>
      <p className={cn("mt-2 rounded-lg px-3 py-2 text-sm", t.newClients > top ? "bg-red-50 text-red-900" : "bg-emerald-50 text-emerald-900")}>
        En los últimos {usual.length} meses entraron entre {low} y {top} alumnos nuevos por mes. {t.newClients > top ? `Esta meta pide ${t.newClients}, más que tu mejor mes: hay que renovar más o vender planes más largos.` : `Esta meta pide ${t.newClients}: se puede.`}
      </p>
      {toClose > 0 && (
        <div className="mt-3 text-sm text-gray-700">
          <p className="font-semibold text-gray-900">Empieza por estas {toClose} personas: ya mostraron interés</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {trials.undecided.length > 0 && <li><b>Asistieron y falta cerrar:</b> {list(trials.undecided)}</li>}
            {trials.noShow.length > 0 && <li><b>No asistieron, volver a agendar:</b> {list(trials.noShow)}</li>}
            {trials.unmarked.length > 0 && <li><b>Falta marcar si vinieron:</b> {list(trials.unmarked)}</li>}
          </ul>
        </div>
      )}
    </section>
  )
}

function GoalsModal({ goals, onClose }: { goals: SalesGoals; onClose: () => void }) {
  const router = useRouter()
  const [v, setV] = useState(goals)
  const [busy, setBusy] = useState(false)
  async function save() {
    setBusy(true)
    try {
      await api("/api/finances/sales-goals", "POST", v)
      toast.success("Metas guardadas")
      router.refresh()
      onClose()
    } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }
  const fields: [keyof SalesGoals, string, string][] = [
    ["retention", "Meta de renovación (%)", "De cada 100 alumnos que vencen, cuántos deben renovar."],
    ["conversion", "Meta de conversión de clases de prueba (%)", "Se usa para calcular cuántas clases de prueba hacen falta."],
    ["margin", "Colchón sobre las obligaciones (%)", "Cubre el IGV de lo que se venda, comisiones e imprevistos."],
    ["catchUpMonths", "Meses para pagar lo atrasado", ""],
  ]
  return (
    <Modal open onClose={onClose} title="Metas del equipo de ventas">
      <div className="space-y-3">
        {fields.map(([k, label, hint]) => <Field key={k} label={label} hint={hint}><Input type="number" inputMode="numeric" value={v[k]} onChange={(e) => setV((s) => ({ ...s, [k]: Number(e.target.value) }))} /></Field>)}
        <div className="flex justify-end gap-2"><Btn variant="outline" onClick={onClose}>Cancelar</Btn><Btn disabled={busy} onClick={save}>Guardar</Btn></div>
      </div>
    </Modal>
  )
}
