"use client"

import { useMemo } from "react"
import { cn } from "@/lib/utils"
import { trainerStyle, UNASSIGNED_TRAINER } from "@/lib/trainers"
import { FIRST_FULL_MONTH, renewalProgress, shiftMonth, type RenewalCycle, type RenewalOdds } from "@/lib/finance/renewal-rules"

// Avance de las renovaciones del mes contra la meta, y cómo cerraron los meses anteriores.

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre"]
const name = (ym: string) => MONTHS[Number(ym.slice(5, 7)) - 1]
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const S = (n: number) => `S/\u00a0${Math.round(n).toLocaleString("es-PE")}`
const PAST = 5

export default function RenewalProgress({ cycles, odds, today, month, goal, trainers }: { cycles: RenewalCycle[]; odds: RenewalOdds; today: string; month: string; goal: number; /** null = ya está filtrado por uno */ trainers: string[] | null }) {
  const now = today.slice(0, 7), day = Number(today.slice(8, 10))
  const p = useMemo(() => renewalProgress(cycles, odds, today, month), [cycles, odds, today, month])
  const past = useMemo(() => Array.from({ length: PAST }, (_, k) => shiftMonth(month < now ? month : now, k - PAST + (month < now ? 1 : 0)))
    .filter((m) => m >= FIRST_FULL_MONTH).map((m) => renewalProgress(cycles, odds, today, m)).filter((x) => x.count > 0), [cycles, odds, today, month, now])
  const team = useMemo(() => {
    if (!trainers) return []
    const before = [1, 2, 3].map((k) => shiftMonth(month, -k)).filter((m) => m >= FIRST_FULL_MONTH && m < now)
    return trainers.map((t) => {
      const own = cycles.filter((c) => c.trainer === t)
      const last = before.map((m) => renewalProgress(own, odds, today, m))
      return { t, now: renewalProgress(own, odds, today, month), renewed: last.reduce((s, x) => s + x.renewed, 0), count: last.reduce((s, x) => s + x.count, 0) }
    }).filter((x) => x.now.count + x.count > 0)
  }, [cycles, odds, today, month, now, trainers])
  if (!p.count) return null

  const target = Math.ceil((p.count * goal) / 100), missing = Math.max(0, target - p.renewed)
  const pct = (n: number) => `${(n / p.count) * 100}%`
  const rows = month === now ? [...past, p] : past
  // Un mes está cerrado cuando ya se sabe qué pasó con todos sus planes
  const closed = past.filter((x) => x.pending === 0), closedCount = closed.reduce((s, x) => s + x.count, 0)
  const avg = closedCount ? Math.round((closed.reduce((s, x) => s + x.renewed, 0) / closedCount) * 100) : null
  const orphans = team.find((x) => x.t === UNASSIGNED_TRAINER.name)
  const mark = <span aria-hidden className="absolute -inset-y-1 w-0.5 bg-gray-900" style={{ left: `${goal}%` }} />

  return (
    <section className="rounded-xl border border-gray-900 bg-white p-4">
      <h2 className="text-sm font-semibold text-gray-600">{month < now ? "Cerró en" : "Avance del mes"}</h2>
      <p className="text-gray-900"><span className="text-4xl font-bold tabular-nums">{p.pct}%</span> <span className="text-sm">{p.renewed} de los {p.count} planes que {month < now ? "vencían" : "vencen"} en {name(month)} {month < now ? "renovaron" : "ya renovaron"}</span></p>

      <div className="relative mt-3 flex h-5 gap-0.5 bg-white" role="img" aria-label={`${p.renewed} renovaron, ${p.pending} faltan y ${p.lost} no renuevan. Meta: ${goal}%`}>
        {p.renewed > 0 && <span className="bg-emerald-600" style={{ width: pct(p.renewed) }} />}
        {p.pending > 0 && <span className="bg-amber-300" style={{ width: pct(p.pending) }} />}
        {p.lost > 0 && <span className="bg-gray-300" style={{ width: pct(p.lost) }} />}
        {mark}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-700">
        {([["bg-emerald-600", "Renovaron", p.renewed], ["bg-amber-300", "Faltan", p.pending], ["bg-gray-300", "No renuevan", p.lost]] as const).map(([c, l, n]) => <span key={l}><span aria-hidden className={cn("mr-1.5 inline-block size-2.5 rounded-sm", c)} />{l}: <b className="tabular-nums">{n}</b></span>)}
        <span><span aria-hidden className="mr-1.5 inline-block h-3 w-0.5 bg-gray-900 align-middle" />Meta: <b>{goal}%</b> ({target})</span>
      </div>

      {p.pending > 0 ? (
        <p className="mt-3 text-sm text-gray-800">
          {missing === 0 ? <>La meta de {goal}% ya está cumplida.</> : missing <= p.pending ? <>Para llegar a la meta {missing === 1 ? "debe" : "deben"} renovar <b>{missing} de los {p.pending} que faltan</b>{p.overdue > 0 && <> ({p.overdue} de {p.pending === 1 ? "ese" : "esos"} {p.pending} ya {p.overdue === 1 ? "venció" : "vencieron"})</>}.</> : <>Aunque renueven los {p.pending} que faltan, no se llega a la meta: el máximo posible es {p.best}%.</>}
          {" "}Si responden como en los últimos meses, cerraría cerca de <b>{p.likely}%</b>. Faltan por renovar planes por {S(p.pendingPen)}.
        </p>
      ) : <p className="mt-3 text-sm text-gray-800">{missing === 0 ? `Se cumplió la meta de ${goal}%.` : `Faltaron ${missing} para la meta de ${goal}%.`} Se perdieron planes por {S(p.lostPen)}.</p>}

      {rows.length > 0 && (
        <div className="mt-4 border-t border-gray-200 pt-3">
          <h3 className="text-sm font-bold text-gray-900">Cómo ha sido últimamente</h3>
          <p className="text-xs text-gray-600">{avg !== null && <>Promedio de los meses cerrados: {avg}%. </>}{month === now && past.length > 0 && <>La parte oscura es lo que se había renovado al día {day}.</>}</p>
          <ul className="mt-2 space-y-2.5">
            {rows.map((x) => {
              const current = x.month === now
              return (
                <li key={x.month} className="grid grid-cols-[5.5rem_1fr_2.75rem] items-center gap-x-2 text-sm">
                  <span className={cn("text-gray-900", x.month === month && "font-bold")}>{cap(name(x.month))}</span>
                  <span className="relative block h-4 bg-gray-100" aria-hidden>
                    <span className="absolute inset-y-0 left-0 bg-emerald-300" style={{ width: `${x.pct}%` }} />
                    {month === now && <span className="absolute inset-y-0 left-0 bg-emerald-700" style={{ width: `${current ? x.pct : x.byDay}%` }} />}
                    {mark}
                  </span>
                  <span className="text-right font-bold tabular-nums text-gray-900">{x.pct}%</span>
                  <span className="col-span-2 col-start-2 text-xs text-gray-600">{x.renewed} de {x.count}{!current && x.pending > 0 ? ` (${x.pending} por definir)` : ""}{current ? ", hasta hoy" : month === now ? `; al día ${day} iba en ${x.byDay}%` : ""}</span>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {team.length > 1 && (
        <div className="mt-4 border-t border-gray-200 pt-3">
          <h3 className="text-sm font-bold text-gray-900">Por entrenador</h3>
          <table className="mt-1 w-full text-sm tabular-nums">
            <thead><tr className="text-right text-xs text-gray-600 [&>th]:py-1 [&>th]:font-medium"><th className="text-left">Entrenador</th><th>{cap(name(month))}</th><th>3 meses anteriores</th></tr></thead>
            <tbody className="divide-y divide-gray-100">
              {team.map((x) => (
                <tr key={x.t} className="text-right [&>td]:py-1.5">
                  <td className={cn("text-left font-medium", trainerStyle(x.t).text)}>{x.t}</td>
                  <td>{x.now.count ? <><b>{x.now.pct}%</b> <span className="text-xs text-gray-600">({x.now.renewed} de {x.now.count})</span></> : "–"}</td>
                  <td>{x.count ? <><b>{Math.round((x.renewed / x.count) * 100)}%</b> <span className="text-xs text-gray-600">({x.renewed} de {x.count})</span></> : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {orphans && orphans.count > orphans.renewed && <p className="mt-1.5 text-xs text-gray-600">{orphans.count - orphans.renewed} que no renovaron en los 3 meses anteriores figuran sin entrenador: el porcentaje de cada entrenador puede verse más alto de lo real.</p>}
        </div>
      )}

      <details className="mt-3 text-xs text-gray-600"><summary className="cursor-pointer font-medium">Cómo se calcula el porcentaje</summary>
        <p className="mt-1">Planes renovados ÷ todos los planes que vencen en el mes, incluidos los que faltan. Solo cuenta un pago registrado. Un plan se da por perdido si dijo que no renueva, está en stand-by o pasaron 30 días. Quien paga tarde cuenta en el mes en que vencía su plan. La comparación empieza en setiembre de 2026, el primer mes con registros completos.</p>
      </details>
    </section>
  )
}
