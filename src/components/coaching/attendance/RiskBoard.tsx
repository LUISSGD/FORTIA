"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { trainerStyle } from "@/lib/trainers"
import { formatYmd } from "@/lib/coaching/dates"
import { api, Btn, Stat } from "@/components/coaching/kit"
import type { AttendanceBoard, AttendanceRow } from "@/lib/coaching/attendance"

const NONE = "Sin entrenador"
const LEVEL = {
  HIGH: { label: "Riesgo alto", cls: "bg-red-100 text-red-800" },
  MID: { label: "Por vigilar", cls: "bg-amber-100 text-amber-900" },
  OK: { label: "Al día", cls: "bg-emerald-100 text-emerald-800" },
  LEARNING: { label: "Juntando datos", cls: "bg-gray-100 text-gray-700" },
  EXPIRED: { label: "Plan vencido", cls: "bg-gray-100 text-gray-700" },
} as const
// Más visitas = más oscuro
const shade = (n: number) => (n === 0 ? "bg-gray-100 text-gray-500" : n === 1 ? "bg-emerald-100 text-emerald-900" : n === 2 ? "bg-emerald-200 text-emerald-900" : n === 3 ? "bg-emerald-300 text-emerald-950" : "bg-emerald-600 text-white")

function planText(c: AttendanceRow) {
  if (c.daysLeft === null) return "Sin fecha de plan"
  if (c.daysLeft < 0) return `Plan vencido el ${formatYmd(c.end!)}`
  return `Plan hasta el ${formatYmd(c.end!)}`
}

export default function RiskBoard({ board }: { board: AttendanceBoard }) {
  const router = useRouter()
  const [trainer, setTrainer] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const trainers = [...new Set(board.clients.map((c) => c.trainer ?? NONE))].sort()
  const rows = board.clients.filter((c) => !trainer || (c.trainer ?? NONE) === trainer)
  const atRisk = rows.filter((c) => c.level === "HIGH" || c.level === "MID")
  const contacted = atRisk.filter((c) => c.contactedOn)
  const high = atRisk.filter((c) => c.level === "HIGH" && !c.contactedOn)
  const mid = atRisk.filter((c) => c.level === "MID" && !c.contactedOn)
  const current = rows.filter((c) => c.level !== "EXPIRED")
  const learning = current.filter((c) => c.level === "LEARNING").length

  async function contact(c: AttendanceRow, undo = false) {
    setBusy(c.id)
    try {
      if (undo) await api("/api/coaching/attendance/contact", "DELETE", { id: c.contactId })
      else await api("/api/coaching/attendance/contact", "POST", { clientId: c.id })
      toast.success(undo ? "Vuelve a la lista" : `Anotado. Si ${c.name.split(" ")[0]} no vuelve en 7 días, saldrá otra vez`)
      router.refresh()
    } catch (e) { toast.error((e as Error).message) } finally { setBusy(null) }
  }

  const card = (c: AttendanceRow) => (
    <li key={c.id} className="space-y-2 rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link href={`/coaching/clients/${c.id}`} className="block truncate text-sm font-semibold text-gray-900 hover:text-orange-600">{c.name}</Link>
          <p className="text-xs text-gray-600"><span className={trainerStyle(c.trainer).text}>{c.trainer ?? NONE}</span> · {planText(c)}</p>
        </div>
        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold", LEVEL[c.level].cls)}>{LEVEL[c.level].label}</span>
      </div>
      <ul className="text-sm text-gray-800">{c.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
      {c.contactedOn ? (
        <div className="flex items-center justify-between gap-2 text-xs text-gray-600">
          <span>Se le escribió el {formatYmd(c.contactedOn)}. Esperando que vuelva.</span>
          <button type="button" disabled={busy === c.id} onClick={() => contact(c, true)} className="shrink-0 underline disabled:opacity-50">Deshacer</button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {c.waUrl
            ? <a href={c.waUrl} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center rounded-lg bg-emerald-600 px-3.5 text-sm font-medium text-white hover:bg-emerald-700">Escribir por WhatsApp</a>
            : <Link href={`/coaching/clients/${c.id}`} className="inline-flex h-9 items-center rounded-lg bg-gray-100 px-3.5 text-sm font-medium text-gray-700">Sin celular válido: agregarlo</Link>}
          <Btn variant="outline" disabled={busy === c.id} onClick={() => contact(c)}>Ya le escribí</Btn>
        </div>
      )}
    </li>
  )

  const list = (title: string, hint: string, items: AttendanceRow[]) => items.length > 0 && (
    <section>
      <h2 className="text-sm font-bold text-gray-900">{title} <span className="font-normal text-gray-500 tabular-nums">{items.length}</span></h2>
      <p className="mb-2 text-xs text-gray-600">{hint}</p>
      <ul className="grid gap-3 md:grid-cols-2">{items.map(card)}</ul>
    </section>
  )

  return (
    <div className="space-y-5">
      {board.registered < 6 && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950">
          <p className="font-semibold">{board.firstMark ? `Juntando datos: ${board.registered} de 6 días con registro` : "Todavía no hay asistencia marcada"}</p>
          <p className="mt-1">Las alertas empiezan con 6 días registrados, para no confundir “no vino” con “nadie lo marcó”. Un día cuenta cuando hay al menos 3 alumnos marcados. La caída de frecuencia necesita unas 4 semanas.</p>
        </div>
      )}
      {board.missing.length > 0 && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
          <b>Días sin registro:</b> {board.missing.map((d) => formatYmd(d)).join(", ")}. No cuentan como faltas. Si el gimnasio abrió, pide que los marquen: se puede hasta 7 días atrás.
        </p>
      )}

      {trainers.length > 1 && (
        <div className="flex flex-wrap gap-1.5" aria-label="Filtrar por entrenador">
          {[null, ...trainers].map((t) => (
            <button key={t ?? "all"} type="button" aria-pressed={trainer === t} onClick={() => setTrainer(t)} className={cn("rounded-full px-3 py-1.5 text-xs font-medium", trainer === t ? "bg-gray-900 text-white" : "bg-white text-gray-700 ring-1 ring-gray-200")}>{t ?? "Todos"}</button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Vinieron hoy" value={rows.filter((c) => c.visitedToday).length} />
        <Stat label="Vinieron en 7 días" value={`${current.filter((c) => c.visits7 > 0).length} de ${current.length}`} hint="alumnos con plan vigente" />
        <Stat label="Riesgo alto" value={high.length} tone={high.length ? "red" : "default"} hint="sin escribirles todavía" />
        <Stat label="Por vigilar" value={mid.length} tone={mid.length ? "yellow" : "default"} hint={learning ? `${learning} aún sin datos suficientes` : undefined} />
      </div>

      {list("Riesgo alto de no renovar", "10 días o más sin venir, o bajó su asistencia y su plan vence en 15 días o menos. Confirma con su entrenador que no vino y escríbele hoy.", high)}
      {list("Por vigilar", "6 días o más sin venir, o vienen la mitad que antes. Conviene escribirles antes de que pasen a riesgo alto.", mid)}
      {list("Ya se les escribió", "Si no vuelven en 7 días, salen otra vez arriba.", contacted)}
      {atRisk.length === 0 && board.registered >= 6 && <p className="rounded-xl border border-gray-200 bg-white p-6 text-center text-sm text-gray-600">Nadie muestra señales de dejar de venir.</p>}

      <section>
        <h2 className="text-sm font-bold text-gray-900">Visitas por semana</h2>
        <p className="mb-2 text-xs text-gray-600">Días que vino cada alumno; la última columna es esta semana. Incluye las clases personalizadas asistidas y lo que registran en su app.</p>
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 text-xs text-gray-600">
                <th className="sticky left-0 bg-white px-3 py-2 text-left font-medium">Alumno</th>
                {board.weeks.map((w, i) => <th key={w} className="px-1 py-2 text-center font-medium whitespace-nowrap">{i === board.weeks.length - 1 ? "Esta" : formatYmd(w)}</th>)}
                <th className="px-3 py-2 text-left font-medium whitespace-nowrap">Última visita</th>
                <th className="px-3 py-2 text-left font-medium">Estado</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className="border-b border-gray-100 last:border-0">
                  <td className="sticky left-0 max-w-36 truncate bg-white px-3 py-1.5 md:max-w-60"><Link href={`/coaching/clients/${c.id}`} className="text-gray-900 hover:text-orange-600">{c.name}</Link></td>
                  {c.weeks.map((n, i) => <td key={i} className="p-1 text-center"><span className={cn("inline-flex h-7 w-8 items-center justify-center rounded-md text-xs font-semibold tabular-nums", shade(n))}>{n}</span></td>)}
                  <td className="px-3 py-1.5 text-xs text-gray-600 whitespace-nowrap">{c.lastVisit ? formatYmd(c.lastVisit) : "Sin visitas"}</td>
                  <td className="px-3 py-1.5"><span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap", LEVEL[c.level].cls)}>{LEVEL[c.level].label}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
