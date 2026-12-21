import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"
import { denyUnless } from "@/lib/staff-access-server"
import { calendarDate } from "@/lib/calendar"
import { todayYmd } from "@/lib/coaching/dates"
import { NO_RENEW_REASONS } from "@/lib/finance/renewal-rules"

const YMD = /^\d{4}-\d{2}-\d{2}$/
const STEPS = ["PRE", "DUE", "LATE"]
const bad = (error: string) => NextResponse.json({ error }, { status: 400 })

/**
 * Qué respondió el alumno sobre su renovación (Renovaciones del mes). Se guarda en los mismos registros que usa Cobranza
 * (`FollowUp` y `RenewalProjectionSkip`), así las dos pantallas dicen lo mismo.
 * Body: { clientId, kind: RENEWAL|PT, key, end, action: "later" (date) | "no" (reason) | "sent" (step) | "talk" (step MID con ok y note, o TEN) | "reset" }
 */
export async function POST(req: Request) {
  const session = await auth()
  const denied = await denyUnless(session, "projection")
  if (denied) return denied
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const str = (v: unknown) => (typeof v === "string" ? v : "")
  const clientId = str(b.clientId), key = str(b.key), end = str(b.end), kind = b.kind === "PT" ? "PT" : "RENEWAL"
  if (!clientId || !key || !YMD.test(end)) return bad("Datos no válidos")
  const createdByName = session?.user?.name ?? null
  // El mes del vencimiento, y el de la ficha si es distinto (Cobranza usa ese)
  const months = [...new Set([end.slice(0, 7), ...(YMD.test(key) ? [key.slice(0, 7)] : [])])]
  const cycle = { clientId, cycleKey: { in: [key, end] }, kind: { in: ["RENEWAL", "PT"] } }
  const mark = (step: string, outcome: string, promise: string | null, note: string | null = null) => {
    const data = { note, outcome, promiseDate: promise ? calendarDate(promise) : null, createdByName, at: new Date() }
    return prisma.followUp.upsert({ where: { clientId_kind_step_cycleKey: { clientId, kind, step, cycleKey: key } }, create: { clientId, kind, step, cycleKey: key, ...data }, update: data })
  }
  // Una respuesta nueva reemplaza a la anterior (los mensajes enviados se conservan)
  const clear = [
    prisma.followUp.deleteMany({ where: { ...cycle, outcome: { in: ["PROMISED", "DISMISSED"] } } }),
    prisma.renewalProjectionSkip.deleteMany({ where: { clientId, yearMonth: { in: months } } }),
  ]

  switch (b.action) {
    case "later": {
      const date = str(b.date)
      if (!YMD.test(date) || date < todayYmd()) return bad("Elige una fecha de hoy en adelante")
      await prisma.$transaction([...clear, mark("PROMISE", "PROMISED", date)])
      return NextResponse.json({ ok: true })
    }
    case "no": {
      const reason = str(b.reason)
      if (!NO_RENEW_REASONS.includes(reason)) return bad("Elige el motivo")
      await prisma.$transaction([
        ...clear,
        prisma.renewalProjectionSkip.createMany({ data: months.map((yearMonth) => ({ clientId, yearMonth, reason, createdByName })) }),
        ...(kind === "PT" ? [mark("PRE", "DISMISSED", null)] : []),
      ])
      return NextResponse.json({ ok: true })
    }
    case "sent": {
      if (!STEPS.includes(str(b.step))) return bad("Paso no válido")
      await mark(str(b.step), "SENT", null)
      return NextResponse.json({ ok: true })
    }
    case "talk": {
      if (b.step === "TEN") { await mark("TEN", "TALKED", null); return NextResponse.json({ ok: true }) }
      if (b.step !== "MID" || typeof b.ok !== "boolean") return bad("Paso no válido")
      const note = str(b.note).trim().slice(0, 200) || null
      if (!b.ok && !note) return bad("Escribe qué hay que corregir")
      await mark("MID", b.ok ? "GOOD" : "ISSUE", null, note)
      return NextResponse.json({ ok: true })
    }
    case "reset":
      await prisma.$transaction(clear)
      return NextResponse.json({ ok: true })
  }
  return bad("Acción no válida")
}
