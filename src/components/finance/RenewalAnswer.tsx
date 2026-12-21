"use client"

import { useState } from "react"
import { Btn, Field, Input, Modal } from "@/components/coaching/kit"
import { NO_RENEW_REASONS } from "@/lib/finance/renewal-rules"

// Ventanas para anotar qué respondió el alumno sobre su renovación (Renovaciones del mes y Hoy usan las mismas).

const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
const endOfMonth = (ymd: string) => new Date(Date.UTC(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)), 0, 12)).toISOString().slice(0, 10)

export function LaterModal({ name, end, promise, today, busy, onClose, onSave }: { name: string; end: string; promise: string | null; today: string; busy: boolean; onClose: () => void; onSave: (date: string) => void }) {
  const [date, setDate] = useState(promise && promise >= today ? promise : "")
  const options = [...(end > today ? [["El día que vence", end]] : []), ["Mañana", addDays(today, 1)], ["En 3 días", addDays(today, 3)], ["En una semana", addDays(today, 7)], ["Fin de mes", endOfMonth(today)]]
  return (
    <Modal open onClose={onClose} title={`¿Cuándo renueva ${name}?`}>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {options.map(([l, d]) => <Btn key={l} size="sm" variant={date === d ? "primary" : "outline"} onClick={() => setDate(d)}>{l}</Btn>)}
        </div>
        <Field label="O elige la fecha en que pagará"><Input type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <div className="flex justify-end gap-2"><Btn variant="outline" onClick={onClose}>Cancelar</Btn><Btn disabled={!date || date < today || busy} onClick={() => onSave(date)}>Guardar</Btn></div>
      </div>
    </Modal>
  )
}

export function NoRenewModal({ name, busy, onClose, onSave }: { name: string; busy: boolean; onClose: () => void; onSave: (reason: string) => void }) {
  return (
    <Modal open onClose={onClose} title={`¿Por qué no renueva ${name}?`}>
      <p className="mb-3 text-sm text-gray-600">El motivo sirve para saber qué mejorar. Si después cambia de opinión, puedes deshacerlo en Renovaciones.</p>
      <div className="flex flex-wrap gap-2">{NO_RENEW_REASONS.map((r) => <Btn key={r} variant="outline" disabled={busy} onClick={() => onSave(r)}>{r}</Btn>)}</div>
    </Modal>
  )
}
