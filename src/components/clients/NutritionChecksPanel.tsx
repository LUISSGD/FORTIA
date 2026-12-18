"use client"

import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { NUTRITION_FINDINGS, TRAINING_ACTIONS, actionLabel, findingLabel, isAlertFinding, suggestedAction } from "@/lib/coaching/nutrition-check-rules"
import type { NutritionCheckRow } from "@/lib/coaching/nutrition-checks"

const dmy = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${ymd.slice(0, 4)}`
const limaToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" })

/** Medida con su cambio respecto al control anterior. goodWhenUp: subir es bueno (masa muscular) o malo (grasa). */
function Measure({ label, value, unit, change, goodWhenUp }: { label: string; value: number | null; unit: string; change: number | null; goodWhenUp?: boolean }) {
  if (value == null) return null
  const tone = change == null || change === 0 || goodWhenUp === undefined ? "text-gray-400" : (change > 0) === goodWhenUp ? "text-emerald-600" : "text-red-600"
  return (
    <span className="rounded-md bg-gray-50 px-1.5 py-0.5">
      {label} <b>{value}{unit}</b>
      {change != null && change !== 0 && <span className={cn("ml-1 text-[11px] font-medium", tone)}>{change > 0 ? "▲" : "▼"}{Math.abs(change)}</span>}
    </span>
  )
}

/**
 * Controles de nutrición del alumno: la nutricionista (o quien lo apunte) registra fecha, medidas, hallazgos y
 * comentario, con una recomendación para el entrenador; el entrenador lo marca como revisado.
 */
export default function NutritionChecksPanel({ clientId, trainerView = false }: { clientId: string; trainerView?: boolean }) {
  const [checks, setChecks] = useState<NutritionCheckRow[] | null>(null)
  const [open, setOpen] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ date: limaToday(), weight: "", bodyFat: "", muscleMass: "", comment: "", findings: [] as string[], trainingAction: "MANTENER", actionTouched: false })
  const [review, setReview] = useState<{ id: string; note: string } | null>(null)

  const load = useCallback(async () => {
    const res = await fetch(`/api/clients/${clientId}/nutrition-checks`)
    if (res.ok) setChecks((await res.json()).checks)
    else setChecks([])
  }, [clientId])
  useEffect(() => { load() }, [load])

  function toggleFinding(k: string) {
    setForm((f) => {
      const findings = f.findings.includes(k) ? f.findings.filter((x) => x !== k) : [...f.findings, k]
      return { ...f, findings, trainingAction: f.actionTouched ? f.trainingAction : suggestedAction(findings) }
    })
  }
  async function save() {
    setSaving(true)
    try {
      const res = await fetch(`/api/clients/${clientId}/nutrition-checks`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "No se pudo guardar")
      toast.success("Control de nutrición registrado")
      setOpen(false)
      setForm({ date: limaToday(), weight: "", bodyFat: "", muscleMass: "", comment: "", findings: [], trainingAction: "MANTENER", actionTouched: false })
      load()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }
  async function markReviewed() {
    if (!review) return
    const res = await fetch(`/api/clients/${clientId}/nutrition-checks`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ checkId: review.id, note: review.note }) })
    if (res.ok) { toast.success("Marcado como revisado"); setReview(null); load() } else toast.error("No se pudo guardar")
  }
  async function remove(c: NutritionCheckRow) {
    if (!confirm(`¿Borrar el control del ${dmy(c.date)}?`)) return
    const res = await fetch(`/api/clients/${clientId}/nutrition-checks?checkId=${c.id}`, { method: "DELETE" })
    if (res.ok) { toast.success("Borrado"); load() } else toast.error("No se pudo borrar")
  }

  const list = checks ?? []
  const shown = showAll ? list : list.slice(0, 3)
  const input = "mt-0.5 block w-full rounded-md border border-gray-300 bg-white px-2 py-1"

  return (
    <div className="space-y-2 text-sm">
      {checks === null && <p className="text-xs text-gray-400">Cargando…</p>}
      {checks && !list.length && <p className="text-gray-400">Aún no tiene controles de nutrición.</p>}
      {list[0]?.needsReview && (
        <p className="rounded-lg bg-amber-50 p-2 text-xs font-medium text-amber-800">⚠️ La nutricionista recomienda: {actionLabel(list[0].trainingAction).toLowerCase()}. {trainerView ? "Revísalo y márcalo como revisado." : "El entrenador aún no lo revisa."}</p>
      )}
      <ul className="space-y-2">
        {shown.map((c, i) => (
          <li key={c.id} className={cn("rounded-lg border p-2", c.needsReview ? "border-amber-300 bg-amber-50/40" : "border-gray-100")}>
            <div className="flex items-start justify-between gap-2">
              <p className="font-medium">🩺 Control del {dmy(c.date)}{i === 0 && <span className="ml-1.5 text-[11px] font-normal text-gray-400">último</span>}</p>
              <button type="button" onClick={() => remove(c)} className="text-[11px] text-gray-400 underline">borrar</button>
            </div>
            {(c.weight != null || c.bodyFat != null || c.muscleMass != null) && (
              <div className="mt-1 flex flex-wrap gap-1.5 text-xs text-gray-700">
                <Measure label="Peso" value={c.weight} unit=" kg" change={c.change.weight} />
                <Measure label="Grasa" value={c.bodyFat} unit="%" change={c.change.bodyFat} goodWhenUp={false} />
                <Measure label="Músculo" value={c.muscleMass} unit=" kg" change={c.change.muscleMass} goodWhenUp />
              </div>
            )}
            {c.findings.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {c.findings.map((f) => <span key={f} className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", isAlertFinding(f) ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700")}>{findingLabel(f)}</span>)}
              </div>
            )}
            {c.comment && <p className="mt-1 whitespace-pre-wrap text-xs text-gray-700">💬 {c.comment}</p>}
            <p className={cn("mt-1 text-xs font-medium", c.trainingAction === "MANTENER" ? "text-gray-500" : "text-amber-700")}>🏋️ {actionLabel(c.trainingAction)}</p>
            {c.reviewedAt ? (
              <p className="mt-0.5 text-[11px] text-emerald-700">✅ Revisado por {c.reviewedBy} el {new Date(c.reviewedAt).toLocaleDateString("es-PE", { timeZone: "America/Lima" })}{c.reviewNote ? `: ${c.reviewNote}` : ""}</p>
            ) : review?.id === c.id ? (
              <div className="mt-1 space-y-1">
                <input value={review.note} onChange={(e) => setReview({ ...review, note: e.target.value })} placeholder="Qué hiciste (opcional): le cambié la rutina, subí volumen…" className={input} />
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setReview(null)} className="px-2 py-1 text-xs text-gray-600">Cancelar</button>
                  <button type="button" onClick={markReviewed} className="rounded-md bg-emerald-600 px-3 py-1 text-xs font-semibold text-white">Marcar revisado</button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setReview({ id: c.id, note: "" })} className="mt-1 text-xs text-emerald-700 underline">✅ Entrenador: marcar revisado</button>
            )}
            <p className="mt-0.5 text-[10px] text-gray-400">Registrado por {c.createdBy ?? "—"}</p>
          </li>
        ))}
      </ul>
      {list.length > 3 && <button type="button" onClick={() => setShowAll(!showAll)} className="text-xs text-gray-500 underline">{showAll ? "Ver menos" : `Ver los ${list.length} controles`}</button>}

      {open ? (
        <div className="space-y-2 rounded-lg bg-gray-50 p-2">
          <label className="block text-xs text-gray-600">Fecha del control
            <input type="date" value={form.date} max={limaToday()} onChange={(e) => setForm({ ...form, date: e.target.value })} className={input} />
          </label>
          <div className="grid grid-cols-3 gap-2">
            <label className="block text-xs text-gray-600">Peso (kg)<input inputMode="decimal" value={form.weight} onChange={(e) => setForm({ ...form, weight: e.target.value })} className={input} /></label>
            <label className="block text-xs text-gray-600">% grasa<input inputMode="decimal" value={form.bodyFat} onChange={(e) => setForm({ ...form, bodyFat: e.target.value })} className={input} /></label>
            <label className="block text-xs text-gray-600">Músculo (kg)<input inputMode="decimal" value={form.muscleMass} onChange={(e) => setForm({ ...form, muscleMass: e.target.value })} className={input} /></label>
          </div>
          <div>
            <p className="text-xs text-gray-600">Resultado del control</p>
            <div className="mt-1 flex flex-wrap gap-1">
              {NUTRITION_FINDINGS.map((f) => (
                <button key={f.key} type="button" onClick={() => toggleFinding(f.key)} className={cn("rounded-full px-2 py-0.5 text-[11px] ring-1", form.findings.includes(f.key) ? (f.alert ? "bg-red-600 text-white ring-red-600" : "bg-emerald-600 text-white ring-emerald-600") : "bg-white text-gray-600 ring-gray-200")}>{f.label}</button>
              ))}
            </div>
          </div>
          <label className="block text-xs text-gray-600">Comentarios para el entrenador
            <textarea rows={3} value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} placeholder="Ej.: bajó masa muscular, priorizar fuerza y subir proteína" className={input} />
          </label>
          <label className="block text-xs text-gray-600">Recomendación para el entrenamiento
            <select value={form.trainingAction} onChange={(e) => setForm({ ...form, trainingAction: e.target.value, actionTouched: true })} className={input}>
              {TRAINING_ACTIONS.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}
            </select>
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-md px-2 py-1 text-xs text-gray-600">Cancelar</button>
            <button type="button" disabled={saving || !form.date} onClick={save} className="rounded-md bg-gray-900 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50">Guardar control</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="text-xs text-orange-600">+ Registrar control de nutrición</button>
      )}
    </div>
  )
}
