"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { NUTRITION_TYPES, nutritionEndFrom, nutritionLabel } from "@/lib/coaching/nutrition-rules"

type Plan = { id: string; type: string; start: string | null; end: string }
const dmy = (ymd: string | null) => (ymd ? `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${ymd.slice(0, 4)}` : "—")

/** Plan de nutrición del cliente (mensual, trimestral, semestral): ver el actual y registrar uno nuevo. */
export default function NutritionPlanPanel({ clientId, plans, today }: { clientId: string; plans: Plan[]; today: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [type, setType] = useState("TRIMESTRAL")
  const [start, setStart] = useState(today)
  const [end, setEnd] = useState("")
  const [saving, setSaving] = useState(false)
  const months = NUTRITION_TYPES.find((t) => t.key === type)?.months ?? 3
  const autoEnd = start ? nutritionEndFrom(start, months) : ""
  const current = plans[0] ?? null
  const daysLeft = current ? Math.round((Date.parse(`${current.end}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000) : null

  async function save() {
    setSaving(true)
    try {
      const res = await fetch(`/api/clients/${clientId}/nutrition-plan`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type, start: start || null, end: end || null }) })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "No se pudo guardar")
      toast.success("Plan de nutrición guardado")
      setOpen(false)
      setEnd("")
      router.refresh()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }
  async function remove(p: Plan) {
    if (!confirm(`¿Borrar el plan de nutrición ${nutritionLabel(p.type).toLowerCase()} que termina el ${dmy(p.end)}?`)) return
    const res = await fetch(`/api/clients/${clientId}/nutrition-plan?planId=${p.id}`, { method: "DELETE" })
    if (res.ok) { toast.success("Borrado"); router.refresh() } else toast.error("No se pudo borrar")
  }

  return (
    <div className="space-y-2 text-sm">
      {current ? (
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-medium">{nutritionLabel(current.type)}</p>
            <p className="text-xs text-gray-500">{dmy(current.start)} → {dmy(current.end)}</p>
            <p className={daysLeft! < 0 ? "text-xs font-medium text-red-600" : daysLeft! <= 7 ? "text-xs font-medium text-amber-700" : "text-xs text-emerald-700"}>
              {daysLeft! < 0 ? `Terminó hace ${-daysLeft!} días` : daysLeft === 0 ? "Termina hoy" : `Termina en ${daysLeft} días`}
            </p>
          </div>
          <button type="button" onClick={() => remove(current)} className="text-[11px] text-gray-400 underline">borrar</button>
        </div>
      ) : (
        <p className="text-gray-400">Sin plan de nutrición.</p>
      )}
      {plans.length > 1 && <p className="text-[11px] text-gray-400">Anteriores: {plans.slice(1).map((p) => `${nutritionLabel(p.type)} hasta ${dmy(p.end)}`).join(" · ")}</p>}
      {open ? (
        <div className="space-y-2 rounded-lg bg-gray-50 p-2">
          <label className="block text-xs text-gray-600">Tipo
            <select value={type} onChange={(e) => setType(e.target.value)} className="mt-0.5 block w-full rounded-md border border-gray-300 bg-white px-2 py-1">
              {NUTRITION_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
          </label>
          <label className="block text-xs text-gray-600">Inicio
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className="mt-0.5 block w-full rounded-md border border-gray-300 bg-white px-2 py-1" />
          </label>
          <label className="block text-xs text-gray-600">Fin <span className="text-gray-400">(vacío = {autoEnd ? dmy(autoEnd) : "inicio + duración"})</span>
            <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="mt-0.5 block w-full rounded-md border border-gray-300 bg-white px-2 py-1" />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-md px-2 py-1 text-xs text-gray-600">Cancelar</button>
            <button type="button" disabled={saving || (!start && !end)} onClick={save} className="rounded-md bg-gray-900 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50">Guardar</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="text-xs text-orange-600">+ {current ? "Renovar / nuevo plan" : "Agregar plan de nutrición"}</button>
      )}
    </div>
  )
}
