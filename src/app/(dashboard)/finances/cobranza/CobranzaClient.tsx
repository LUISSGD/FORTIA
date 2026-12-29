"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { Btn, Field, Input, Modal, Textarea, api } from "@/components/coaching/kit"
import type { CollectionItem } from "@/lib/finance/collections"
import type { Area } from "@/lib/finance/collection-rules"

// Cobranza del día, pensada para el celular: a quién escribir, con el mensaje listo, y a quién ya se le escribió.
// Dos vías separadas: Membresías (por fecha de vencimiento) y Personalizados (por clases que le quedan).

type Data = {
  today: string
  items: CollectionItem[]
  waiting: CollectionItem[]
  contacted: CollectionItem[]
  templates: { key: string; label: string; text: string; edited: boolean }[]
  totalActive: number
  noPhone: { id: string; name: string; phone: string }[]
  recent: { id: string; name: string; step: string; kind: string; outcome: string; at: string; by: string | null }[]
}

const money = (n: number, c?: string) => `${c === "USD" ? "US$" : "S/"} ${n.toLocaleString("es-PE", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`
/** Suma por moneda: "S/ 1,200 + US$ 140" (no se mezclan soles con dólares). */
const totals = (list: { amount: number; currency?: string }[]) => {
  const pen = list.filter((i) => i.currency !== "USD").reduce((s, i) => s + i.amount, 0)
  const usd = list.filter((i) => i.currency === "USD").reduce((s, i) => s + i.amount, 0)
  return [pen || !usd ? money(pen) : null, usd ? money(usd, "USD") : null].filter(Boolean).join(" + ")
}
const dm = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`
const URL_ = "/api/finances/collections"

const AREAS: { key: Area; label: string; hint: string }[] = [
  { key: "MEMBERSHIP", label: "Membresías", hint: "Van por fecha: 5 días antes, el día que vence y cada semana si ya venció." },
  { key: "PT", label: "Personalizados", hint: "Van por clases: cuando le quedan 2 o menos, o terminó su paquete." },
]

const GROUPS: { key: string; title: string; hint?: string; tone: string; area?: Area; match: (i: CollectionItem) => boolean }[] = [
  { key: "promise", title: "Hoy prometieron pagar", tone: "text-violet-700", match: (i) => i.step === "PROMISE" },
  { key: "ptDue", area: "PT", title: "Terminaron su paquete", tone: "text-red-600", match: (i) => i.kind === "PT" && i.step === "DUE" },
  { key: "ptPre", area: "PT", title: "Por terminar su paquete", hint: "Les quedan 2 clases o menos, o su última clase agendada es esta semana.", tone: "text-amber-600", match: (i) => i.kind === "PT" && i.step === "PRE" },
  { key: "ptLate", area: "PT", title: "Terminaron hace más de una semana", hint: "Vuelven a aparecer cada semana, hasta 60 días después de terminar o hasta que marques que no renuevan.", tone: "text-sky-700", match: (i) => i.kind === "PT" && i.step === "LATE" },
  { key: "due", title: "Vence hoy", tone: "text-red-600", match: (i) => i.kind === "RENEWAL" && i.step === "DUE" },
  { key: "late", title: "Ya venció", hint: "Siguen activos. Vuelven a aparecer cada semana hasta que paguen o marques que no renuevan.", tone: "text-red-600", match: (i) => i.kind === "RENEWAL" && i.step === "LATE" },
  { key: "balance", title: "Saldos por cobrar", tone: "text-orange-600", match: (i) => i.kind === "BALANCE" && i.step !== "PROMISE" },
  { key: "pre", title: "Vence en los próximos 5 días", tone: "text-amber-600", match: (i) => i.kind === "RENEWAL" && i.step === "PRE" },
  { key: "reactivate", title: "Para reactivar", hint: "En stand-by o marcados como no renueva. Vencieron hace 7 a 60 días.", tone: "text-sky-700", match: (i) => i.step === "REACTIVATE" },
]

const daysTo = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000)
type Mode = "today" | "waiting" | "contacted"

const clases = (n: number) => `${n} ${n === 1 ? "clase" : "clases"}`

function when(i: CollectionItem) {
  if (i.kind === "PT") {
    if (i.step === "PRE") return `quedan ${clases(i.classesLeft ?? 0)}${i.dueDate ? ` · última clase ${dm(i.dueDate)}` : ""}`
    // Aún con clases por marcar o agendar (sale aquí porque prometió pagar): no decir que terminó
    if (i.classesLeft && i.dueDate) return `última clase ${dm(i.dueDate)} · ${(i.daysLeft ?? 0) < 0 ? `${clases(i.classesLeft)} sin marcar` : `quedan ${clases(i.classesLeft)}`}`
    const ago = -(i.daysLeft ?? 0)
    return ago <= 0 ? "terminó hoy" : ago === 1 ? "terminó ayer" : `terminó hace ${ago} días`
  }
  if (i.daysLeft === null) return "sin fecha límite"
  if (i.daysLeft === 0) return "vence hoy"
  if (i.daysLeft === 1) return "vence mañana"
  if (i.daysLeft > 0) return `vence en ${i.daysLeft} días`
  return i.daysLeft === -1 ? "venció ayer" : `venció hace ${-i.daysLeft} días`
}

export default function CobranzaClient({ initialArea }: { initialArea: Area }) {
  const [area, setArea] = useState<Area>(initialArea)
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [asking, setAsking] = useState<string | null>(null)
  const [promise, setPromise] = useState<CollectionItem | null>(null)
  const [phones, setPhones] = useState(false)
  const [messages, setMessages] = useState(false)

  const load = useCallback(async () => {
    try {
      setData(await api<Data>(URL_))
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])
  useEffect(() => { load() }, [load])

  async function post(body: object, ok?: string) {
    try {
      await api(URL_, "POST", body)
      if (ok) toast.success(ok)
      await load()
      return true
    } catch (e) {
      toast.error((e as Error).message)
      return false
    }
  }

  async function record(i: CollectionItem, outcome: "SENT" | "PROMISED" | "DISMISSED", ok: string, promiseDate?: string) {
    setBusy(i.id)
    const done = await post({ action: "record", clientId: i.clientId, kind: i.kind, step: i.step, cycleKey: i.cycleKey, outcome, promiseDate }, ok)
    setBusy(null)
    setAsking(null)
    return done
  }

  if (error) return <main className="flex-1 p-6 text-sm text-red-600">{error} <button className="underline" onClick={load}>Reintentar</button></main>
  if (!data) return <main className="flex-1 p-6 text-sm text-gray-500">Cargando…</main>

  const pick = (a: Area) => {
    setArea(a)
    const url = new URL(window.location.href)
    if (a === "PT") url.searchParams.set("vista", "personalizados")
    else url.searchParams.delete("vista")
    window.history.replaceState(null, "", url)
  }
  const pending = (a: Area) => data.items.filter((i) => i.area === a && i.step !== "REACTIVATE")
  const open = (a: Area) => [...pending(a), ...data.waiting.filter((i) => i.area === a), ...data.contacted.filter((i) => i.area === a)]
  const mine = data.items.filter((i) => i.area === area)
  const toCollect = pending(area)
  const waitingHere = data.waiting.filter((i) => i.area === area)
  const contactedHere = data.contacted.filter((i) => i.area === area)
  const areaInfo = AREAS.find((a) => a.key === area)!

  const card = (i: CollectionItem, tone: string, mode: Mode) => (
    <li key={i.id} className={cn("rounded-xl border bg-white p-3 space-y-2", mode === "waiting" ? "border-violet-200" : "border-gray-200", busy === i.id && "opacity-50")}>
      <div className="flex items-start justify-between gap-3">
        <Link href={`/coaching/clients/${i.clientId}?tab=membership`} className="min-w-0">
          <p className="truncate text-sm font-semibold text-gray-900">
            {i.name}
            {i.standby && <span className="ml-1.5 rounded bg-gray-100 px-1 text-[10px] font-normal text-gray-500">stand-by</span>}
          </p>
          <p className="truncate text-xs text-gray-500">{i.kind === "BALANCE" ? "Saldo · " : ""}{i.plan || "Sin plan"}</p>
          <p className={cn("text-xs font-medium", tone)}>{i.dueDate && i.kind !== "PT" ? `${dm(i.dueDate)} · ` : ""}{when(i)}</p>
          {mode === "waiting" && i.promiseDate && (
            <p className="text-xs font-semibold text-violet-700">🤝 Prometió pagar el {dm(i.promiseDate)} · {(() => { const d = daysTo(data.today, i.promiseDate); return d === 1 ? "mañana" : `en ${d} días` })()}</p>
          )}
          {mode !== "waiting" && i.lastContact && <p className="text-[11px] text-gray-500">✉️ Le escribiste el {dm(i.lastContact)}</p>}
        </Link>
        {i.amount > 0 && <p className="shrink-0 text-sm font-bold tabular-nums text-gray-900">{money(i.amount, i.currency)}</p>}
      </div>

      {asking === i.id ? (
        <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm">
          <span className="font-medium text-emerald-900">¿Le enviaste el mensaje?</span>
          <span className="flex gap-2">
            <Btn size="sm" disabled={busy === i.id} onClick={() => record(i, "SENT", "Registrado ✓")}>Sí</Btn>
            <Btn size="sm" variant="outline" onClick={() => setAsking(null)}>No</Btn>
          </span>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          {i.waUrl ? (
            // En una promesa no se registra el envío: así no se pierde la fecha prometida
            <a href={i.waUrl} target="_blank" rel="noreferrer" onClick={() => mode !== "waiting" && setAsking(i.id)} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700">WhatsApp</a>
          ) : (
            <PhoneInput clientId={i.clientId} initial="" compact onSaved={load} />
          )}
          {mode === "today" && <Btn size="sm" variant="outline" disabled={busy === i.id} onClick={() => record(i, "SENT", "Registrado ✓")}>Ya le escribí</Btn>}
          <Btn size="sm" variant="outline" disabled={busy === i.id} onClick={() => setPromise(i)}>{mode === "waiting" || i.step === "PROMISE" ? "Cambiar fecha" : "Prometió pagar"}</Btn>
          <Link href={`/coaching/clients/${i.clientId}?tab=${i.kind === "BALANCE" ? "payments" : "membership"}`}><Btn size="sm" variant="outline">Registrar pago</Btn></Link>
          {i.kind === "RENEWAL" && i.step !== "REACTIVATE" && i.dueDate && (
            <Btn size="sm" variant="ghost" disabled={busy === i.id} onClick={() => confirm(`¿${i.name} no renueva? También se marca en Renovaciones.`) && post({ action: "noRenew", clientId: i.clientId, dueDate: i.dueDate }, "Marcado: no renueva")}>No renueva</Btn>
          )}
          {i.kind === "PT" && (
            <Btn size="sm" variant="ghost" disabled={busy === i.id} onClick={() => confirm(`¿${i.name} no renueva su paquete personalizado? Ya no aparecerá por este paquete.`) && record(i, "DISMISSED", "Marcado: no renueva")}>No renueva</Btn>
          )}
          {(i.step === "REACTIVATE" || (i.kind === "BALANCE" && mode !== "today")) && (
            <Btn size="sm" variant="ghost" disabled={busy === i.id} onClick={() => confirm(`¿No volver a mostrar a ${i.name} por este cobro?`) && record(i, "DISMISSED", "Ya no aparecerá")}>No escribirle</Btn>
          )}
        </div>
      )}
    </li>
  )

  return (
    <main className="flex-1 p-3 md:p-6">
      <div className="max-w-2xl mx-auto space-y-4 pb-24">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-gray-900">Cobranza de hoy</h1>
            <p className="text-sm text-gray-500">
              {toCollect.length ? <><b className="text-gray-800">{toCollect.length}</b> para escribir hoy · <b className="text-gray-800">{totals(toCollect)}</b></> : `Hoy no tienes a quién escribir en ${areaInfo.label.toLowerCase()} 🎉`}
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <Link href="/finances/cobranza/bot"><Btn size="sm" variant="outline">🤖 Avisos del bot</Btn></Link>
            <Btn size="sm" variant="outline" onClick={() => setMessages(true)}>Mensajes</Btn>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="Tipo de cobro">
          {AREAS.map((a) => {
            const list = pending(a.key)
            const on = area === a.key
            return (
              <button key={a.key} type="button" role="tab" aria-selected={on} onClick={() => pick(a.key)}
                className={cn("rounded-xl border bg-white px-3 py-2.5 text-left transition-colors", on ? "border-gray-900 ring-1 ring-gray-900" : "border-gray-200 hover:border-gray-400")}>
                <p className="text-sm font-bold text-gray-900">{a.label}</p>
                <p className="text-xs text-gray-500"><b className="tabular-nums text-gray-800">{open(a.key).length}</b> por cobrar · {totals(open(a.key))}</p>
                <p className="text-[11px] text-gray-400">{list.length} para escribir hoy</p>
              </button>
            )
          })}
        </div>
        <p className="-mt-2 text-[11px] text-gray-500">{areaInfo.hint}{area === "PT" && <> El detalle de clases está en <Link href="/training-plans" className="underline">Entrena. Personal</Link>.</>}</p>

        {/* Todo lo que está por cobrar en esta pestaña: nada queda escondido */}
        <div className="grid grid-cols-3 gap-2 text-center">
          {([["Escribir hoy", toCollect, "text-red-700", "#hoy"], ["Prometieron pagar", waitingHere, "text-violet-700", "#prometieron"], ["Esperando respuesta", contactedHere, "text-sky-700", "#esperando"]] as const).map(([label, list, tone, href]) => (
            <a key={label} href={href} className="rounded-xl border border-gray-200 bg-white px-2 py-2">
              <p className={cn("text-[11px] font-semibold", tone)}>{label}</p>
              <p className="text-lg font-bold tabular-nums text-gray-900">{list.length}</p>
              <p className="text-[11px] tabular-nums text-gray-500">{list.length ? totals(list) : "—"}</p>
            </a>
          ))}
        </div>

        {data.noPhone.length > 0 && (
          <button onClick={() => setPhones(true)} className="w-full rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-left text-sm text-amber-900">
            📱 <b>{data.noPhone.length} de {data.totalActive} clientes activos no tienen celular.</b> Sin celular no puedes escribirles desde aquí. <span className="underline">Completarlos →</span>
          </button>
        )}

        <span id="hoy" />
        {GROUPS.filter((g) => !g.area || g.area === area).map((g) => {
          const rows = mine.filter(g.match)
          if (!rows.length) return null
          return (
            <section key={g.key} className="space-y-2">
              <div>
                <h2 className={cn("text-sm font-bold", g.tone)}>{g.title} · {rows.length}</h2>
                {g.hint && <p className="text-[11px] text-gray-500">{g.hint}</p>}
              </div>
              <ul className="space-y-2">{rows.map((i) => card(i, g.tone, "today"))}</ul>
            </section>
          )
        })}

        {waitingHere.length > 0 && (
          <section id="prometieron" className="space-y-2 scroll-mt-20">
            <div>
              <h2 className="text-sm font-bold text-violet-700">Prometieron pagar · {waitingHere.length} · {totals(waitingHere)}</h2>
              <p className="text-[11px] text-gray-500">Ordenados por la fecha que prometieron. Si te dan otra fecha, toca "Cambiar fecha". El día prometido suben a "Hoy prometieron pagar".</p>
            </div>
            <ul className="space-y-2">{waitingHere.map((i) => card(i, "text-gray-600", "waiting"))}</ul>
          </section>
        )}

        {contactedHere.length > 0 && (
          <section id="esperando" className="space-y-2 scroll-mt-20">
            <div>
              <h2 className="text-sm font-bold text-sky-700">Ya les escribiste, esperando respuesta · {contactedHere.length} · {totals(contactedHere)}</h2>
              <p className="text-[11px] text-gray-500">Todavía no pagan ni prometieron fecha. Los vencidos vuelven arriba a la semana de tu último mensaje.</p>
            </div>
            <ul className="space-y-2">{contactedHere.map((i) => card(i, "text-gray-600", "contacted"))}</ul>
          </section>
        )}

        {data.recent.length > 0 && (
          <details className="rounded-xl border border-gray-200 bg-white px-4 py-3">
            <summary className="cursor-pointer text-sm font-semibold text-gray-700">Registrado en los últimos 3 días · {data.recent.length}</summary>
            <ul className="mt-2 space-y-1 text-xs text-gray-600">
              {data.recent.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2">
                  <span className="truncate">{dm(r.at)} · {r.name} · {r.outcome === "PROMISED" ? "prometió pagar" : r.outcome === "DISMISSED" ? "no escribirle" : "se le escribió"}{r.kind === "BALANCE" ? " (saldo)" : r.kind === "PT" ? " (personalizado)" : ""}</span>
                  <button className="shrink-0 text-gray-400 underline" onClick={() => post({ action: "undo", id: r.id }, "Deshecho")}>deshacer</button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      {promise && <PromiseModal item={promise} today={data.today} onClose={() => setPromise(null)} onSave={(d) => record(promise, "PROMISED", "Fecha de pago guardada", d).then((ok) => ok && setPromise(null))} />}
      {phones && (
        <Modal open onClose={() => { setPhones(false); load() }} title={`Celulares por completar · ${data.noPhone.length}`}>
          <p className="mb-3 text-xs text-gray-500">Escribe el celular y pasa al siguiente: se guarda solo. Para otro país, empieza con + y el código.</p>
          <ul className="space-y-2">
            {data.noPhone.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate text-sm text-gray-800">{c.name}</span>
                <PhoneInput clientId={c.id} initial={c.phone} />
              </li>
            ))}
          </ul>
        </Modal>
      )}
      {messages && <MessagesModal area={area} templates={data.templates.filter((t) => (area === "PT" ? !t.key.startsWith("RENEWAL_") : !t.key.startsWith("PT_")))} onClose={() => { setMessages(false); load() }} />}
    </main>
  )
}

/** Casilla de celular que se guarda sola al salir (o con Enter). */
function PhoneInput({ clientId, initial, compact, onSaved }: { clientId: string; initial: string; compact?: boolean; onSaved?: () => void }) {
  const [value, setValue] = useState(initial)
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle")
  async function save() {
    if (!value.trim() || value === initial || state === "saving" || state === "saved") return
    setState("saving")
    try {
      const r = await api<{ phone: string }>(URL_, "POST", { action: "setPhone", clientId, phone: value })
      setValue(r.phone)
      setState("saved")
      onSaved?.()
    } catch (e) {
      setState("error")
      toast.error((e as Error).message)
    }
  }
  return (
    <span className="flex shrink-0 items-center gap-1">
      <input
        type="tel"
        inputMode="tel"
        value={value}
        onChange={(e) => { setValue(e.target.value); setState("idle") }}
        onBlur={save}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        placeholder={compact ? "Agregar celular" : "987654321"}
        aria-label="Celular"
        className={cn("w-36 rounded-lg border px-2 py-1.5 text-sm", state === "error" ? "border-red-400" : state === "saved" ? "border-emerald-400" : "border-gray-300")}
      />
      <span className="w-4 text-xs">{state === "saved" ? "✓" : state === "saving" ? "…" : ""}</span>
    </span>
  )
}

function PromiseModal({ item, today, onClose, onSave }: { item: CollectionItem; today: string; onClose: () => void; onSave: (ymd: string) => void }) {
  const [date, setDate] = useState(item.promiseDate && item.promiseDate > today ? item.promiseDate : "")
  return (
    <Modal open onClose={onClose} title={`${item.name}: ¿cuándo prometió pagar?`}>
      <div className="space-y-3">
        {item.promiseDate && <p className="text-sm text-gray-600">Fecha que había prometido: <b>{dm(item.promiseDate)}</b></p>}
        <Field label="Nueva fecha" hint="Sigue en la lista, en “Prometieron pagar”. Ese día sube a “Hoy prometieron pagar”.">
          <Input type="date" value={date} min={today} onChange={(e) => setDate(e.target.value)} autoFocus />
        </Field>
        <div className="flex justify-end gap-2">
          <Btn variant="outline" onClick={onClose}>Cancelar</Btn>
          <Btn disabled={!date || date <= today} onClick={() => onSave(date)}>Guardar</Btn>
        </div>
      </div>
    </Modal>
  )
}

function MessagesModal({ area, templates, onClose }: { area: Area; templates: Data["templates"]; onClose: () => void }) {
  const [texts, setTexts] = useState(() => Object.fromEntries(templates.map((t) => [t.key, t.text])))
  const [saved, setSaved] = useState<string | null>(null)
  async function save(key: string, text: string) {
    try {
      await api(URL_, "POST", { action: "setTemplate", key, text })
      setSaved(key)
      toast.success(text ? "Mensaje guardado" : "Volvió al mensaje original")
      if (!text) onClose()
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  return (
    <Modal open onClose={onClose} title={`Mensajes de WhatsApp · ${area === "PT" ? "Personalizados" : "Membresías"}`} wide>
      <p className="mb-3 text-xs text-gray-500">
        Puedes usar <b>{"{nombre}"}</b>, <b>{"{plan}"}</b>, <b>{"{fecha}"}</b>, <b>{"{monto}"}</b>{area === "PT" && <> y <b>{"{clases}"}</b> (las que le quedan)</>}; se reemplazan solos. El monto no sale si no lo escribes.
      </p>
      <div className="space-y-4">
        {templates.map((t) => (
          <div key={t.key} className="space-y-1">
            <Field label={t.label}>
              <Textarea value={texts[t.key]} maxLength={600} onChange={(e) => { setSaved(null); setTexts((s) => ({ ...s, [t.key]: e.target.value })) }} />
            </Field>
            <div className="flex justify-end gap-2">
              {t.edited && <Btn size="sm" variant="ghost" onClick={() => save(t.key, "")}>Volver al original</Btn>}
              <Btn size="sm" variant="outline" disabled={texts[t.key] === t.text || !texts[t.key].trim() || saved === t.key} onClick={() => save(t.key, texts[t.key])}>{saved === t.key ? "Guardado ✓" : "Guardar"}</Btn>
            </div>
          </div>
        ))}
      </div>
    </Modal>
  )
}
