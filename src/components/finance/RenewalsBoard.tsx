"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { trainerStyle } from "@/lib/trainers"
import { renewalSummary, type RenewalCycle, type RenewalStatus } from "@/lib/finance/renewal-rules"

// Renovaciones en un solo lugar: qué vence, quién renovó (y cuánto tardó), qué está pendiente y qué se perdió.

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"]
const monthLabel = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`
const dm = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`
const pen = (n: number) => `S/ ${Math.round(n).toLocaleString("es-PE")}`
const money = (n: number, c: string) => `${c === "USD" ? "US$" : "S/"} ${n.toLocaleString("es-PE", { maximumFractionDigits: 2 })}`
const days = (n: number) => `${n} ${Math.abs(n) === 1 ? "día" : "días"}`

const STATUS: Record<RenewalStatus, { label: string; cls: string }> = {
  overdue: { label: "Vencido sin pagar", cls: "bg-red-100 text-red-800" },
  upcoming: { label: "Por vencer", cls: "bg-amber-100 text-amber-800" },
  early: { label: "Renovó antes", cls: "bg-emerald-100 text-emerald-800" },
  on_time: { label: "Renovó a tiempo", cls: "bg-emerald-100 text-emerald-800" },
  late: { label: "Renovó tarde", cls: "bg-lime-100 text-lime-800" },
  lost: { label: "No renovó", cls: "bg-gray-200 text-gray-700" },
}
const VIEWS = [
  { key: "all", label: "Todos", match: () => true },
  { key: "pending", label: "Pendientes", match: (c: RenewalCycle) => c.status === "upcoming" || c.status === "overdue" },
  { key: "renewed", label: "Renovaron", match: (c: RenewalCycle) => ["early", "on_time", "late"].includes(c.status) },
  { key: "late", label: "Renovaron tarde", match: (c: RenewalCycle) => c.status === "late" },
  { key: "lost", label: "No renovaron", match: (c: RenewalCycle) => c.status === "lost" },
] as const
const ORDER: Record<RenewalStatus, number> = { overdue: 0, upcoming: 1, late: 2, on_time: 3, early: 4, lost: 5 }

function detail(c: RenewalCycle) {
  if (c.status === "upcoming") return c.daysSinceEnd === 0 ? "Vence hoy" : `Vence en ${days(-c.daysSinceEnd)}`
  if (c.status === "overdue") return `Venció hace ${days(c.daysSinceEnd)}`
  if (c.status === "lost") return c.skipped ? "Marcado: no renueva" : c.standby ? "En stand-by" : `Venció hace ${days(c.daysSinceEnd)}`
  const g = c.gapDays!
  return g < 0 ? `Pagó ${days(-g)} antes de vencer` : g === 0 ? "Pagó el día que vencía" : `Pagó ${days(g)} después de vencer`
}

export default function RenewalsBoard({ cycles: initial, today, rate, trainers }: { cycles: RenewalCycle[]; today: string; rate: number; trainers: string[] }) {
  const [cycles, setCycles] = useState(initial)
  const months = useMemo(() => [...new Set(cycles.map((c) => c.end.slice(0, 7)))].sort().reverse(), [cycles])
  const [month, setMonth] = useState<string>(months.includes(today.slice(0, 7)) ? today.slice(0, 7) : "all")
  const [kind, setKind] = useState<"all" | "MEMBERSHIP" | "PT">("all")
  const [trainer, setTrainer] = useState<string>("all")
  const [view, setView] = useState<(typeof VIEWS)[number]["key"]>("all")
  const [q, setQ] = useState("")

  // Filtros que definen el grupo (mes, tipo, entrenador); el estado y la búsqueda solo filtran la lista
  const scoped = useMemo(() => cycles.filter((c) => (kind === "all" || c.kind === kind) && (trainer === "all" || c.trainer === trainer)), [cycles, kind, trainer])
  const inMonth = useMemo(() => scoped.filter((c) => month === "all" || c.end.startsWith(month)), [scoped, month])
  const s = useMemo(() => renewalSummary(inMonth), [inMonth])
  const list = inMonth
    .filter(VIEWS.find((v) => v.key === view)!.match)
    .filter((c) => !q || c.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || (a.status === "lost" ? b.end.localeCompare(a.end) : a.end.localeCompare(b.end)))
  const trend = useMemo(() => {
    const last = [...new Set(scoped.map((c) => c.end.slice(0, 7)))].filter((m) => m <= today.slice(0, 7)).sort().slice(-6)
    return last.map((m) => ({ m, ...renewalSummary(scoped.filter((c) => c.end.startsWith(m))) }))
  }, [scoped, today])
  const maxBucket = Math.max(1, ...s.buckets.map((b) => b.n))
  const hasUsd = inMonth.some((c) => c.currency === "USD")

  async function toggleSkip(c: RenewalCycle) {
    const skip = !c.skipped
    if (skip && !confirm(`¿${c.name} no va a renovar? Sale de lo pendiente y de la Proyección.`)) return
    const res = await fetch("/api/finances/renewal-projection", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clientId: c.clientId, yearMonth: c.end.slice(0, 7), skip }) })
    if (!res.ok) return toast.error("No se pudo guardar")
    setCycles((prev) => prev.map((x) => (x.id === c.id ? { ...x, skipped: skip, status: skip ? "lost" : x.end >= today ? "upcoming" : x.daysSinceEnd > 30 || x.standby ? "lost" : "overdue" } : x)))
    toast.success(skip ? "Marcado: no renueva" : "Vuelve a pendientes")
  }

  const card = "rounded-xl border border-gray-200 bg-white p-3"
  return (
    <div className="mx-auto w-full max-w-5xl space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Renovaciones</h1>
          <p className="text-sm text-gray-500">Cada plan que vence: si renovó, cuánto tardó y cuánto dinero está en juego. Membresías y personalizados juntos.</p>
        </div>
        <Link href="/finances/cobranza" className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">Cobrar pendientes →</Link>
      </div>

      {/* Filtros */}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <select value={month} onChange={(e) => setMonth(e.target.value)} className="rounded-lg border border-gray-300 bg-white px-2 py-2 text-sm" aria-label="Mes de vencimiento">
          <option value="all">Todos los meses</option>
          {months.map((m) => <option key={m} value={m}>Vencen en {monthLabel(m)}</option>)}
        </select>
        <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="rounded-lg border border-gray-300 bg-white px-2 py-2 text-sm" aria-label="Tipo de plan">
          <option value="all">Membresías y personalizados</option>
          <option value="MEMBERSHIP">Solo membresías</option>
          <option value="PT">Solo personalizados</option>
        </select>
        <select value={trainer} onChange={(e) => setTrainer(e.target.value)} className="rounded-lg border border-gray-300 bg-white px-2 py-2 text-sm" aria-label="Entrenador">
          <option value="all">Todos los entrenadores</option>
          {trainers.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar cliente" className="rounded-lg border border-gray-300 bg-white px-2 py-2 text-sm" />
      </div>

      {/* Números del grupo */}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <div className={card}>
          <p className="text-xs font-semibold text-gray-500">Vencen</p>
          <p className="text-2xl font-bold tabular-nums text-gray-900">{s.count}</p>
          <p className="text-xs text-gray-500">{pen(s.expectedPen)} en juego</p>
        </div>
        <div className={card}>
          <p className="text-xs font-semibold text-emerald-700">Renovaron</p>
          <p className="text-2xl font-bold tabular-nums text-gray-900">{s.renewed}{s.rate !== null && <span className="ml-1 text-sm font-semibold text-emerald-700">{s.rate}%</span>}</p>
          <p className="text-xs text-gray-500">{pen(s.renewedPen)} cobrados</p>
        </div>
        <div className={card}>
          <p className="text-xs font-semibold text-amber-700">Pendientes</p>
          <p className="text-2xl font-bold tabular-nums text-gray-900">{s.pending}</p>
          <p className="text-xs text-gray-500">{pen(s.pendingPen)}{s.overdue > 0 && <span className="font-semibold text-red-700"> · {s.overdue} ya vencidos</span>}</p>
        </div>
        <div className={card}>
          <p className="text-xs font-semibold text-gray-600">No renovaron</p>
          <p className="text-2xl font-bold tabular-nums text-gray-900">{s.lost}</p>
          <p className="text-xs text-gray-500">{pen(s.lostPen)} perdidos</p>
        </div>
      </div>
      <p className="-mt-2 text-[11px] text-gray-400">
        % de renovación = renovaron ÷ (renovaron + no renovaron); los pendientes todavía no cuentan. "No renovó" = pasaron 30 días, está en stand-by o lo marcaste.
        {hasUsd && ` Los pagos en dólares se suman en soles a ${rate.toFixed(2)}.`}
      </p>

      {/* Cuánto tardan */}
      <div className="grid gap-2 md:grid-cols-2">
        <section className={card}>
          <h2 className="text-sm font-bold text-gray-900">¿Cuánto tardan en renovar?</h2>
          {s.renewed === 0 ? <p className="mt-2 text-sm text-gray-400">Todavía nadie renovó en este grupo.</p> : (
            <>
              <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                <div><p className="text-lg font-bold tabular-nums text-gray-900">{s.medianGap! <= 0 ? "Antes" : days(s.medianGap!)}</p><p className="text-[11px] leading-tight text-gray-500">{s.medianGap! <= 0 ? "la mitad renueva antes de vencer" : "la mitad renueva hasta este día después de vencer"}</p></div>
                <div><p className="text-lg font-bold tabular-nums text-gray-900">{s.avgDaysWithout !== null ? days(s.avgDaysWithout) : "—"}</p><p className="text-[11px] leading-tight text-gray-500">en promedio sin plan antes de renovar</p></div>
                <div><p className="text-lg font-bold tabular-nums text-gray-900">{s.onTimeRate ?? "—"}%</p><p className="text-[11px] leading-tight text-gray-500">renueva a tiempo (hasta 3 días)</p></div>
              </div>
              <ul className="mt-3 space-y-1">
                {s.buckets.map((b, i) => (
                  <li key={b.label} className="flex items-center gap-2 text-xs">
                    <span className="w-28 shrink-0 text-gray-600">{b.label}</span>
                    <span className="h-3 flex-1 overflow-hidden rounded bg-gray-100"><span className={cn("block h-full rounded", i <= 1 ? "bg-emerald-500" : i <= 3 ? "bg-amber-400" : "bg-red-400")} style={{ width: `${(b.n / maxBucket) * 100}%` }} /></span>
                    <span className="w-6 shrink-0 text-right tabular-nums text-gray-700">{b.n}</span>
                  </li>
                ))}
              </ul>
              {(s.upgrades > 0 || s.downgrades > 0) && <p className="mt-2 text-xs text-gray-500">{s.upgrades} renovaron por más · {s.downgrades} por menos</p>}
            </>
          )}
        </section>
        <section className={card}>
          <h2 className="text-sm font-bold text-gray-900">Mes a mes</h2>
          <p className="text-[11px] text-gray-500">Por mes en que vencía el plan (con los filtros de tipo y entrenador).</p>
          <table className="mt-2 w-full text-xs">
            <thead><tr className="text-left text-gray-500"><th className="py-1 font-medium">Mes</th><th className="font-medium text-right">Vencen</th><th className="font-medium text-right">Renovaron</th><th className="font-medium text-right">%</th><th className="font-medium text-right">Tardan</th></tr></thead>
            <tbody className="divide-y divide-gray-100">
              {trend.map((t) => (
                <tr key={t.m} className={cn("cursor-pointer hover:bg-gray-50", month === t.m && "bg-gray-50 font-semibold")} onClick={() => setMonth(t.m)}>
                  <td className="py-1.5 capitalize">{monthLabel(t.m)}</td>
                  <td className="text-right tabular-nums">{t.count}</td>
                  <td className="text-right tabular-nums">{t.renewed}{t.pending > 0 && <span className="text-amber-700"> +{t.pending}?</span>}</td>
                  <td className={cn("text-right tabular-nums", t.rate !== null && (t.rate >= 70 ? "text-emerald-700" : t.rate < 50 ? "text-red-700" : "text-amber-700"))}>{t.rate ?? "—"}{t.rate !== null && "%"}</td>
                  <td className="text-right tabular-nums">{t.medianGap === null ? "—" : t.medianGap <= 0 ? "antes" : days(t.medianGap)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-[11px] text-gray-400">"+N?" = todavía pendientes. Toca un mes para verlo.</p>
        </section>
      </div>

      {/* Lista */}
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Estado">
        {VIEWS.map((v) => (
          <button key={v.key} type="button" role="tab" aria-selected={view === v.key} onClick={() => setView(v.key)}
            className={cn("rounded-full px-3 py-1.5 text-xs font-medium", view === v.key ? "bg-gray-900 text-white" : "bg-white text-gray-600 ring-1 ring-gray-200 hover:bg-gray-50")}>
            {v.label} <span className="tabular-nums opacity-70">{inMonth.filter(v.match).length}</span>
          </button>
        ))}
      </div>
      {list.length === 0 ? (
        <p className={cn(card, "p-6 text-center text-sm text-gray-400")}>No hay renovaciones con estos filtros.</p>
      ) : (
        <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
          {list.map((c) => {
            const st = STATUS[c.status]
            return (
              <li key={c.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <Link href={`/coaching/clients/${c.clientId}?tab=membership`} className="font-semibold text-sm text-gray-900 hover:text-orange-600">{c.name}</Link>
                  <p className="truncate text-xs text-gray-500">
                    <span className={cn("mr-1 rounded px-1 text-[10px] font-semibold", c.kind === "PT" ? "bg-violet-100 text-violet-800" : "bg-sky-100 text-sky-800")}>{c.kind === "PT" ? "Personalizado" : "Membresía"}</span>
                    <span className={trainerStyle(c.trainer).text}>{c.trainer}</span> · {c.plan}
                  </p>
                  <p className="text-xs text-gray-600">Vence {dm(c.end)} · {detail(c)}</p>
                  {c.next && (c.next.change !== "same" || c.next.currency !== c.currency || c.next.amount !== c.amount) && (
                    <p className="text-xs text-gray-500">Renovó con {c.next.plan} por {money(c.next.amount, c.next.currency)}{c.next.change === "up" ? " ↑" : c.next.change === "down" ? " ↓" : ""}</p>
                  )}
                  {c.warning && <p className="text-xs font-medium text-orange-700">⚠ {c.warning}</p>}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", st.cls)}>{st.label}</span>
                  <span className="text-sm font-bold tabular-nums text-gray-900">{money(c.amount, c.currency)}</span>
                  {(c.status === "upcoming" || c.status === "overdue" || (c.status === "lost" && c.skipped)) && (
                    <button type="button" onClick={() => toggleSkip(c)} className="text-[11px] text-gray-500 underline">{c.skipped ? "Sí va a renovar" : "No renueva"}</button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      <p className="text-xs text-gray-400">Para escribirles con el mensaje listo usa <Link href="/finances/cobranza" className="underline">Cobranza</Link>. Los saldos de pagos parciales están en Cobranza.</p>
    </div>
  )
}
