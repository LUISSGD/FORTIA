"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import type { DirectoryClient } from "@/lib/clients-directory"
import { formatYmd, formatYmdLong, todayYmd } from "@/lib/coaching/dates"
import { programEndLabel } from "@/lib/coaching/program-dates"
import { trainerStyle } from "@/lib/trainers"

// La misma pantalla "👥 Clientes" de Fortia Chats: totales, grupos, entrenador, buscador y una tarjeta por cliente.

const NO_TRAINER = "Sin entrenador"
const trainerOf = (c: DirectoryClient) => c.trainer || NO_TRAINER
const digits = (s: string | null) => (s ?? "").replace(/\D/g, "")
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()

const VIEWS = [
  { key: "ACTIVE", label: "Activos", match: (c: DirectoryClient) => c.status === "ACTIVE" },
  { key: "NOPHONE", label: "Sin WhatsApp", match: (c: DirectoryClient) => !c.phoneOk },
  { key: "STANDBY", label: "Stand-by", match: (c: DirectoryClient) => c.status !== "ACTIVE" },
  { key: "ALL", label: "Todos", match: () => true },
] as const
type ViewKey = (typeof VIEWS)[number]["key"]

function membershipLabel(c: DirectoryClient): { text: string; tone: string } {
  const d = c.membershipDaysLeft
  if (!c.membershipEnd || d === null) return { text: "Sin membresía registrada", tone: "text-gray-500" }
  const date = formatYmdLong(c.membershipEnd).toLowerCase()
  if (d < 0) return { text: `Membresía venció ${d === -1 ? "ayer" : `hace ${-d} días`} (${date})`, tone: "text-red-700" }
  if (d === 0) return { text: "Membresía vence hoy", tone: "text-orange-700" }
  if (d <= 7) return { text: `Membresía hasta ${date} · ${d === 1 ? "mañana" : `en ${d} días`}`, tone: "text-orange-700" }
  return { text: `Membresía hasta ${date}`, tone: "text-gray-500" }
}

function programLabel(c: DirectoryClient) {
  if (!c.program) return "Sin rutina asignada"
  return `Rutina: ${c.program}${c.programDaysLeft !== null ? ` · ${programEndLabel(c.programDaysLeft)}` : ""}`
}

function birthday(ymd: string) {
  const [y, m, d] = ymd.split("-").map(Number)
  const today = todayYmd()
  const age = Number(today.slice(0, 4)) - y - (today.slice(5) < ymd.slice(5) ? 1 : 0)
  return `🎂 ${d}/${m} (${age} años)`
}

function details(c: DirectoryClient) {
  return [
    c.dni && `DNI ${c.dni}`,
    c.birthDate && birthday(c.birthDate),
    c.partner && `👥 Pareja de ${c.partner}`,
    `Cliente desde ${formatYmd(c.since, true).replace(/^\d+ /, "")}`,
  ].filter(Boolean).join(" · ")
}

export default function ClientsDirectory({ clients }: { clients: DirectoryClient[] }) {
  const [view, setView] = useState<ViewKey>("ACTIVE")
  const [trainer, setTrainer] = useState("")
  const [q, setQ] = useState("")
  const [editing, setEditing] = useState<string | null>(null)

  const inView = clients.filter(VIEWS.find((v) => v.key === view)!.match)
  const trainers = [...new Set(inView.map(trainerOf))].sort((a, b) => a.localeCompare(b, "es"))
  // Si el entrenador elegido no tiene clientes en este grupo, se muestran todos
  const picked = trainers.includes(trainer) ? trainer : ""
  const term = plain(q.trim()), num = digits(q)
  const list = inView.filter((c) =>
    (!picked || trainerOf(c) === picked) &&
    (!term || plain(c.name).includes(term) || (num.length >= 3 && (digits(c.phone).includes(num) || digits(c.dni).includes(num)))))

  const active = clients.filter((c) => c.status === "ACTIVE")
  const activeNoPhone = active.filter((c) => !c.phoneOk).length

  return (
    <div className="-mx-3 space-y-2.5 bg-[#f0f2f5] p-3 md:mx-0 md:rounded-2xl md:p-4">
      <div className="grid grid-cols-3 gap-2">
        <Total value={active.length} label="activos" />
        <Total value={activeNoPhone} label="activos sin WhatsApp" alert={activeNoPhone > 0} />
        <Total value={clients.length - active.length} label="en stand-by" />
      </div>

      <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
        {VIEWS.map((v) => (
          <button
            key={v.key}
            type="button"
            aria-pressed={view === v.key}
            onClick={() => setView(v.key)}
            className={cn("flex-1 whitespace-nowrap rounded-xl border bg-white px-3 py-2 text-[13px]", view === v.key ? "border-gray-900 font-semibold text-gray-900" : "border-gray-200 text-gray-500 hover:text-gray-900")}
          >
            {v.label} · {clients.filter(v.match).length}
          </button>
        ))}
      </div>

      <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
        {["", ...trainers].map((t) => (
          <button
            key={t || "todos"}
            type="button"
            aria-pressed={picked === t}
            onClick={() => setTrainer(t)}
            className={cn("shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-[13px]", picked === t ? "bg-emerald-100 font-semibold text-emerald-800" : "text-gray-500 hover:bg-gray-100")}
          >
            {t || "Todos"} <b className="font-semibold">{t ? inView.filter((c) => trainerOf(c) === t).length : inView.length}</b>
          </button>
        ))}
      </div>

      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Buscar por nombre, celular o DNI"
        aria-label="Buscar por nombre, celular o DNI"
        className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-base outline-none focus:border-emerald-500"
      />

      <p className="pt-1 text-[13px] font-bold text-gray-900">{list.length} {list.length === 1 ? "cliente" : "clientes"}</p>

      {list.length === 0 && (
        <p className="py-8 text-center text-sm text-gray-500">{view === "NOPHONE" && !term ? "🎉 Todos tienen su WhatsApp registrado." : "Nadie coincide con la búsqueda."}</p>
      )}
      <ul className="space-y-2">
        {list.map((c) => {
          const m = membershipLabel(c)
          return (
            <li key={c.clientId} className={cn("rounded-xl border-l-4 bg-white px-3 py-2.5 shadow-sm", trainerStyle(c.trainer).bar)}>
              <div className="flex items-center gap-2">
                <Link href={`/coaching/clients/${c.clientId}`} className="flex-1 font-semibold text-gray-900 hover:underline">{c.name}</Link>
                {c.status !== "ACTIVE" && <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-500">Stand-by</span>}
              </div>
              <p className="mt-0.5 text-[13px] text-gray-500">{trainerOf(c)} · {c.plan || "Sin plan"}</p>
              <p className={cn("mt-0.5 text-[13px] font-semibold", m.tone)}>{m.text}</p>
              <p className="mt-0.5 text-xs text-gray-500">{programLabel(c)}</p>
              <p className="mt-0.5 text-xs text-gray-500">{details(c)}</p>
              <Phone client={c} editing={editing === c.clientId} onEdit={(on) => setEditing(on ? c.clientId : null)} />
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function Total({ value, label, alert }: { value: number; label: string; alert?: boolean }) {
  return (
    <div className="rounded-xl bg-white px-2 py-2.5 text-center shadow-sm">
      <b className={cn("block text-xl", alert ? "text-red-700" : "text-gray-900")}>{value}</b>
      <span className="text-xs text-gray-500">{label}</span>
    </div>
  )
}

const pill = "rounded-full border border-gray-200 bg-white px-3 py-1.5 text-[13px] text-gray-900 hover:bg-gray-50 disabled:opacity-50"

function Phone({ client: c, editing, onEdit }: { client: DirectoryClient; editing: boolean; onEdit: (on: boolean) => void }) {
  if (editing) return <PhoneForm client={c} onClose={() => onEdit(false)} />
  const d = digits(c.phone)
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[13px]">
      {c.phoneOk ? (
        <>
          <span>📱 <b className="font-semibold">{/^9\d{8}$/.test(d) ? d.replace(/(\d{3})(\d{3})(\d{3})/, "$1 $2 $3") : c.phone}</b></span>
          <a href={`https://wa.me/${d.length === 9 ? `51${d}` : d}`} target="_blank" rel="noopener noreferrer" className="text-sky-700 hover:underline">💬 WhatsApp</a>
          <button type="button" className={pill} onClick={() => onEdit(true)}>✏️ Cambiar</button>
        </>
      ) : (
        <>
          <span className="font-semibold text-red-700">{c.phone ? `Celular no válido (${c.phone})` : "Sin WhatsApp"}</span>
          <button type="button" className={pill} onClick={() => onEdit(true)}>➕ Registrar WhatsApp</button>
        </>
      )}
    </div>
  )
}

function PhoneForm({ client: c, onClose }: { client: DirectoryClient; onClose: () => void }) {
  const router = useRouter()
  const [phone, setPhone] = useState(c.phone ?? "")
  const [duplicate, setDuplicate] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function save(force = false) {
    if (saving) return
    if (!phone.trim()) return toast.error("Escribe el número")
    setSaving(true)
    try {
      const res = await fetch("/api/coaching/clients/phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: c.clientId, phone, force }),
      })
      const data = (await res.json().catch(() => ({}))) as { error?: string }
      if (res.status === 409) return setDuplicate(data.error ?? "Ese número ya está en otra ficha")
      if (!res.ok) throw new Error(data.error ?? "No se pudo guardar")
      toast.success(`WhatsApp de ${c.name} guardado`)
      router.refresh()
      onClose()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="mt-1.5 flex flex-wrap items-center gap-2 text-[13px]" onSubmit={(e) => { e.preventDefault(); save() }}>
      <input
        type="tel"
        inputMode="tel"
        autoFocus
        value={phone}
        onChange={(e) => { setPhone(e.target.value); setDuplicate(null) }}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
        placeholder="987654321 o +54 911…"
        aria-label={`WhatsApp de ${c.name}`}
        className="min-w-[150px] flex-1 rounded-lg border border-gray-300 px-2.5 py-1.5 text-base outline-none focus:border-emerald-500"
      />
      <button type="submit" disabled={saving} className="rounded-full bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">{saving ? "Guardando…" : "Guardar"}</button>
      <button type="button" disabled={saving} className={pill} onClick={onClose} aria-label="Cancelar">✕</button>
      {duplicate && (
        <p className="basis-full text-orange-700">
          {duplicate}. ¿Es el mismo número (por ejemplo, una pareja)?{" "}
          <button type="button" disabled={saving} className={pill} onClick={() => save(true)}>Guardar igual</button>
        </p>
      )}
    </form>
  )
}
