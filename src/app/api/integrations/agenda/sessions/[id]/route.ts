import { NextResponse } from "next/server"
import { botGuard } from "@/lib/integrations/bot"
import { updateTrainingSession } from "@/lib/coaching/session-update"

export const dynamic = "force-dynamic"

/**
 * PATCH /api/integrations/agenda/sessions/[id] — Fortia Chats marca una clase personalizada:
 * { attended: true | false | null } (asistió / no asistió / deshacer) o { reprogram: true, scheduledDate, startTime }.
 * Mismas reglas que el panel del entrenador (updateTrainingSession).
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = botGuard(req)
  if (denied) return denied
  const { id } = await params
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const allowed: Record<string, unknown> = {}
  for (const k of ["attended", "scheduledDate", "startTime", "reprogram"]) if (k in body) allowed[k] = body[k]
  const r = await updateTrainingSession(id, allowed)
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status })
  const s = r.plan.sessions.find((x) => x.id === id)
  console.log(`[agenda Fortia Chats] ${typeof body.by === "string" ? body.by : "?"} cambió la clase ${id}`)
  return NextResponse.json({ ok: true, attended: s?.attended ?? null })
}
