import { NextResponse } from "next/server"
import { addAttendanceContact, getAttendanceBoard } from "@/lib/coaching/attendance"
import { botGuard } from "@/lib/integrations/bot"
import { prisma } from "@/lib/prisma"

export const dynamic = "force-dynamic"

/** GET /api/integrations/attendance/risk — quién deja de venir (lo mismo que Asistencia en la app), sin montos. */
export async function GET(req: Request) {
  const denied = botGuard(req)
  if (denied) return denied
  return NextResponse.json(await getAttendanceBoard())
}

/** POST { clientId, by } anota "Ya le escribí"; { undo: id } lo deshace. */
export async function POST(req: Request) {
  const denied = botGuard(req)
  if (denied) return denied
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
  if (typeof body.undo === "string" && body.undo) {
    await prisma.attendanceContact.deleteMany({ where: { id: body.undo } })
    return NextResponse.json({ ok: true })
  }
  const r = await addAttendanceContact(body.clientId, typeof body.by === "string" && body.by.trim() ? `${body.by.trim().slice(0, 40)} (Fortia Chats)` : "Fortia Chats")
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r, { status: 201 })
}
