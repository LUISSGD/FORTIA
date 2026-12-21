import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { botGuard } from "@/lib/integrations/bot"
import { parseTrialInput, serializeTrial } from "@/lib/coaching/trials"
import { syncLeadFromTrial } from "@/lib/coaching/leads"

export const dynamic = "force-dynamic"

/**
 * PATCH /api/integrations/agenda/trials/[id] — el equipo marca o cambia una clase de prueba desde Fortia Chats:
 * { status: "ATTENDED" | "NO_SHOW" | "SCHEDULED" | "CANCELLED" } y/o { date, startTime, trainer }, y { enrolled: true | false | null, lostReason } (¿se inscribió?).
 * Igual que en la app (no como el bot, que solo toca clases todavía agendadas).
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = botGuard(req)
  if (denied) return denied
  const { id } = await params
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const allowed: Record<string, unknown> = {}
  for (const k of ["date", "startTime", "trainer", "status", "notes", "enrolled", "lostReason"]) if (k in body) allowed[k] = body[k]
  const r = parseTrialInput(allowed, true)
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 })
  const exists = await prisma.trialClass.findUnique({ where: { id }, select: { id: true } })
  if (!exists) return NextResponse.json({ error: "Clase de prueba no encontrada" }, { status: 404 })
  const trial = await prisma.trialClass.update({ where: { id }, data: r.data })
  await syncLeadFromTrial(trial)
  console.log(`[agenda Fortia Chats] ${typeof body.by === "string" ? body.by : "?"} cambió la clase de prueba ${id}`)
  return NextResponse.json(serializeTrial(trial))
}
