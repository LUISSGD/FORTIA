"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { trainerStyle } from "@/lib/trainers"
import { Btn, Field, Input, Modal, api } from "@/components/coaching/kit"
import { LaterModal, NoRenewModal } from "./RenewalAnswer"
import type { RenewalTalk } from "@/lib/finance/renewal-talks"

// "Hablar antes de que venzan": a mitad del plan se pregunta cómo le va; 10 días antes, si continúa.

const dm = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`
const inDays = (n: number) => (n === 0 ? "vence hoy" : n === 1 ? "vence mañana" : `vence en ${n} días`)

const SECTIONS = [
  { key: "TEN", title: "¿Continúa? Le quedan 10 días o menos", hint: "Muéstrale su avance y pregúntale si sigue. Se queda aquí hasta que anotes su respuesta.", match: (t: RenewalTalk) => t.step === "TEN" },
  { key: "FIX", title: "Algo por corregir", hint: "Lo dijeron a mitad del plan. Resuélvelo antes de hablar de renovar.", match: (t: RenewalTalk) => t.step === "FIX" },
  { key: "MID", title: "¿Cómo le va? Está a mitad de su plan", hint: "Pregúntale del 1 al 10 cómo se siente. Si dice 7 o menos, hay algo por corregir.", match: (t: RenewalTalk) => t.step === "MID" },
] as const

type Ask = { t: RenewalTalk; view: "menu" | "later" | "no" | "issue" }

export default function RenewalTalks({ talks, today }: { talks: RenewalTalk[]; today: string }) {
  const router = useRouter()
  const [trainer, setTrainer] = useState<string | null>(null)
  const [ask, setAsk] = useState<Ask | null>(null)
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const trainers = [...new Set(talks.map((t) => t.trainer))].sort()
  const shown = talks.filter((t) => !trainer || t.trainer === trainer)

  async function save(t: RenewalTalk, body: object, ok: string) {
    setBusy(true)
    try {
      await api("/api/finances/renewals", "POST", { clientId: t.clientId, kind: t.track.kind, key: t.track.key, end: t.end, ...body })
      toast.success(ok)
      setAsk(null); setNote("")
      router.refresh()
    } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }

  const close = () => { setAsk(null); setNote("") }
  const go = (view: Ask["view"]) => ask && setAsk({ ...ask, view })
  return (
    <section className="min-w-0 rounded-xl border border-gray-200 bg-white p-4 md:col-span-2">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-bold text-gray-900">💬 Hablar antes de que venzan {talks.length > 0 && <span className="ml-1 rounded-full bg-violet-100 px-2 py-0.5 text-xs text-violet-800">{talks.length}</span>}</h2>
        <Link href="/finances/renovaciones" className="shrink-0 text-xs font-medium text-orange-600 hover:underline">Renovaciones →</Link>
      </div>
      {talks.length === 0 && <p className="mt-1 text-xs text-gray-500">Ya hablaste con todos los que tocaban.</p>}
      {trainers.length > 1 && (
        <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Filtrar por entrenador">
          {[null, ...trainers].map((t) => (
            <button key={t ?? "all"} type="button" aria-pressed={trainer === t} onClick={() => setTrainer(t)} className={cn("rounded-full px-3 py-1.5 text-xs font-medium", trainer === t ? "bg-gray-900 text-white" : "bg-white text-gray-700 ring-1 ring-gray-200")}>{t ?? "Todos"} <span className="tabular-nums">{t ? talks.filter((x) => x.trainer === t).length : talks.length}</span></button>
          ))}
        </div>
      )}
      <div className="mt-3 space-y-4">
        {SECTIONS.map((s) => {
          const rows = shown.filter(s.match)
          return rows.length > 0 && (
            <div key={s.key}>
              <h3 className="text-sm font-semibold text-gray-900">{s.title} · {rows.length}</h3>
              <p className="text-xs text-gray-600">{s.hint}</p>
              <ul className="mt-1 grid grid-cols-1 gap-x-6 md:grid-cols-2">
                {rows.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 border-b border-gray-100 py-2">
                    <div className="min-w-0">
                      <Link href={`/coaching/clients/${t.clientId}`} className="block truncate text-sm font-medium text-gray-900 hover:text-orange-600">{t.name}</Link>
                      <p className="text-xs text-gray-600"><span className={trainerStyle(t.trainer).text}>{t.trainer}</span> · {dm(t.end)}, {inDays(t.daysLeft)}</p>
                      {t.mid && !t.mid.ok && <p className="text-xs font-medium text-red-700">{t.mid.note || "Hay algo que corregir"}</p>}
                      {t.thinking && <p className="text-xs text-violet-700">El {dm(t.thinking)} dijo que lo estaba pensando</p>}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {t.waUrl && s.key !== "FIX" && <a href={t.waUrl} target="_blank" rel="noreferrer" className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-600">WhatsApp</a>}
                      {s.key === "FIX"
                        ? <Btn size="sm" variant="outline" disabled={busy} onClick={() => save(t, { action: "talk", step: "MID", ok: true, note: t.mid?.note ?? "" }, "Anotado: resuelto")}>Resuelto</Btn>
                        : <Btn size="sm" variant="outline" onClick={() => setAsk({ t, view: "menu" })}>Anotar</Btn>}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>

      {ask?.view === "menu" && ask.t.step === "TEN" && (
        <Modal open onClose={close} title={`¿Qué dijo ${ask.t.name}?`}>
          <div className="grid gap-2">
            <Btn onClick={() => go("later")}>Sí renueva</Btn>
            <Btn variant="outline" disabled={busy} onClick={() => save(ask.t, { action: "talk", step: "TEN" }, "Anotado: vuelve a salir en 3 días")}>Lo está pensando</Btn>
            <Btn variant="outline" onClick={() => go("no")}>No renueva</Btn>
          </div>
        </Modal>
      )}
      {ask?.view === "menu" && ask.t.step === "MID" && (
        <Modal open onClose={close} title={`¿Cómo le va a ${ask.t.name}?`}>
          <div className="grid gap-2">
            <Btn disabled={busy} onClick={() => save(ask.t, { action: "talk", step: "MID", ok: true }, "Anotado: está contento")}>Está contento (8 a 10)</Btn>
            <Btn variant="outline" onClick={() => go("issue")}>Hay algo que corregir (7 o menos)</Btn>
          </div>
        </Modal>
      )}
      {ask?.view === "issue" && (
        <Modal open onClose={close} title={`¿Qué hay que corregir con ${ask.t.name}?`}>
          <div className="space-y-3">
            <Field label="Lo que te dijo"><Input value={note} maxLength={200} placeholder="Ej.: la clase de las 7 está muy llena" onChange={(e) => setNote(e.target.value)} /></Field>
            <div className="flex justify-end gap-2"><Btn variant="outline" onClick={close}>Cancelar</Btn><Btn disabled={!note.trim() || busy} onClick={() => save(ask.t, { action: "talk", step: "MID", ok: false, note }, "Anotado: queda por corregir")}>Guardar</Btn></div>
          </div>
        </Modal>
      )}
      {ask?.view === "later" && <LaterModal name={ask.t.name} end={ask.t.end} promise={null} today={today} busy={busy} onClose={close} onSave={(date) => save(ask.t, { action: "later", date }, `Anotado: paga el ${dm(date)}`)} />}
      {ask?.view === "no" && <NoRenewModal name={ask.t.name} busy={busy} onClose={close} onSave={(reason) => save(ask.t, { action: "no", reason }, "Anotado: no renueva")} />}
    </section>
  )
}
