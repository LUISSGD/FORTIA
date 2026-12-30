"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Check, Search } from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { trainerStyle } from "@/lib/trainers"
import { formatYmdLong } from "@/lib/coaching/dates"
import { api } from "@/components/coaching/kit"
import type { MarkList, MarkRow } from "@/lib/coaching/attendance"

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
const NONE = "Sin entrenador"

/** Lista para marcar con un toque a los alumnos que vinieron. Solo se marca quien vino; nadie queda como "faltó". */
export default function MarkAttendance({ data, base }: { data: MarkList; base: string }) {
  const router = useRouter()
  const [q, setQ] = useState("")
  const [trainer, setTrainer] = useState<string | null>(null)
  // Lo tocado en este celular se ve al instante; al recargar manda lo guardado
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [saving, setSaving] = useState<Record<string, boolean>>({})
  const pending = useRef(0)
  const [seenData, setSeenData] = useState(data)
  if (seenData !== data) { setSeenData(data); setTouched({}) }

  // Al volver a la pantalla, traer lo que marcaron los demás
  useEffect(() => {
    const onShow = () => document.visibilityState === "visible" && pending.current === 0 && router.refresh()
    document.addEventListener("visibilitychange", onShow)
    return () => document.removeEventListener("visibilitychange", onShow)
  }, [router])

  const isMarked = (r: MarkRow) => touched[r.id] ?? r.marked
  const came = (r: MarkRow) => r.fromClass || isMarked(r)

  async function toggle(r: MarkRow) {
    if (saving[r.id]) return
    const attended = !isMarked(r)
    pending.current++
    setTouched((t) => ({ ...t, [r.id]: attended }))
    setSaving((s) => ({ ...s, [r.id]: true }))
    try {
      await api("/api/trainer/attendance", "POST", { clientId: r.id, date: data.date, attended })
    } catch (e) {
      setTouched((t) => ({ ...t, [r.id]: !attended }))
      toast.error(`No se guardó a ${r.name}: ${(e as Error).message}`)
    } finally {
      pending.current--
      setSaving((s) => ({ ...s, [r.id]: false }))
    }
  }

  const trainers = [...new Set(data.rows.map((r) => r.trainer ?? NONE))].sort()
  const shown = data.rows.filter((r) => (!trainer || (r.trainer ?? NONE) === trainer) && (!q || norm(r.name).includes(norm(q))))
  // Se agrupa por lo guardado, no por lo recién tocado: así la lista no se mueve bajo el dedo al marcar varios seguidos
  const saved = (r: MarkRow) => r.fromClass || r.marked
  const todo = shown.filter((r) => !saved(r))
  const groups = [
    { title: "Suelen venir este día", rows: todo.filter((r) => r.usual) },
    { title: todo.some((r) => r.usual) ? "Los demás" : "Por marcar", rows: todo.filter((r) => !r.usual) },
    { title: "Ya marcados", rows: shown.filter(saved) },
  ]
  const total = data.rows.filter(came).length
  const isToday = data.date === data.today

  return (
    <div className="space-y-4">
      <div className="flex gap-1.5 overflow-x-auto pb-1" aria-label="Día">
        {data.days.map((d, i) => (
          <Link key={d} href={`${base}${base.includes("?") ? "&" : "?"}dia=${d}`} replace aria-current={d === data.date ? "date" : undefined}
            className={cn("shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold", d === data.date ? "bg-gray-900 text-white" : "bg-white text-gray-700 ring-1 ring-gray-200")}>
            {i === 0 ? "Hoy" : i === 1 ? "Ayer" : formatYmdLong(d).replace(/^(\p{L}{3})\p{L}*/u, "$1")}
          </Link>
        ))}
      </div>

      <p className="text-sm text-gray-700" aria-live="polite">
        <b className="text-2xl font-black text-gray-900 tabular-nums">{total}</b> {total === 1 ? "alumno vino" : "alumnos vinieron"} {isToday ? "hoy" : `el ${formatYmdLong(data.date).toLowerCase()}`}
      </p>

      <div className="space-y-2">
        <div className="relative">
          <Search className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar alumno…" aria-label="Buscar alumno" className="h-10 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-base outline-none focus:border-orange-400 md:text-sm" />
        </div>
        {trainers.length > 1 && (
          <div className="flex flex-wrap gap-1.5" aria-label="Filtrar por entrenador">
            {[null, ...trainers].map((t) => (
              <button key={t ?? "all"} type="button" aria-pressed={trainer === t} onClick={() => setTrainer(t)} className={cn("rounded-full px-3 py-1.5 text-xs font-medium", trainer === t ? "bg-gray-900 text-white" : "bg-white text-gray-700 ring-1 ring-gray-200")}>{t ?? "Todos"}</button>
            ))}
          </div>
        )}
      </div>

      {shown.length === 0 && <p className="py-8 text-center text-sm text-gray-500">Ningún alumno coincide.</p>}
      {groups.map((g) => g.rows.length > 0 && (
        <section key={g.title}>
          <h2 className="mb-1.5 text-sm font-semibold text-gray-900">{g.title} <span className="font-normal text-gray-500 tabular-nums">{g.rows.length}</span></h2>
          <ul className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200 bg-white">
            {g.rows.map((r) => {
              const on = came(r)
              return (
                <li key={r.id}>
                  <button type="button" disabled={r.fromClass} aria-pressed={on} onClick={() => toggle(r)} className={cn("flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left", on ? "bg-emerald-50" : "active:bg-gray-50")}>
                    <span className={cn("h-2 w-2 shrink-0 rounded-full", trainerStyle(r.trainer).dot)} title={r.trainer ?? NONE} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-gray-900">{r.name}</span>
                      <span className={cn("block text-xs", !on && (r.daysSince ?? 0) >= 6 ? "font-medium text-red-700" : "text-gray-500")}>
                        {r.fromClass ? "Contado por su clase" : on ? (r.markedBy && touched[r.id] === undefined ? `Marcó ${r.markedBy}` : "Toca para quitar") : r.daysSince === null ? "Sin visitas en 4 semanas" : r.daysSince === 1 ? "Vino el día anterior" : `Última visita: ${r.daysSince} días antes`}
                      </span>
                      {r.pendingClass && !r.fromClass && <span className="block text-xs text-amber-700">Tiene clase personalizada: márcala también en la agenda</span>}
                    </span>
                    <span className={cn("flex h-9 shrink-0 items-center gap-1 rounded-xl px-3 text-xs font-bold", on ? "bg-emerald-600 text-white" : "border border-gray-300 text-gray-700")}>
                      {on ? <><Check className="h-4 w-4" /> Vino</> : "Marcar"}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
