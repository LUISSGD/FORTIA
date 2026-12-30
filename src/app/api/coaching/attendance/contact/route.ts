import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { addAttendanceContact } from "@/lib/coaching/attendance"
import { jsonError, requireCoach, str } from "@/lib/coaching/auth"

/** Anota que ya se le escribió a un alumno que dejó de venir. Body: { clientId } */
export async function POST(request: Request) {
  const guard = await requireCoach()
  if ("error" in guard) return guard.error
  const r = await addAttendanceContact((await request.json().catch(() => ({}))).clientId, guard.session.user?.name ?? null)
  return "error" in r ? jsonError(r.error, r.status) : NextResponse.json(r, { status: 201 })
}

/** Deshace la anotación. Body: { id } */
export async function DELETE(request: Request) {
  const guard = await requireCoach()
  if ("error" in guard) return guard.error
  const id = str((await request.json().catch(() => ({}))).id)
  if (!id) return jsonError("Datos inválidos")
  await prisma.attendanceContact.deleteMany({ where: { id } })
  return NextResponse.json({ ok: true })
}
