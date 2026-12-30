import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { jsonError, requireCoach, str } from "@/lib/coaching/auth"

/** Anota que ya se le escribió a un alumno que dejó de venir. Body: { clientId } */
export async function POST(request: Request) {
  const guard = await requireCoach()
  if ("error" in guard) return guard.error
  const clientId = str((await request.json().catch(() => ({}))).clientId)
  if (!clientId || !(await prisma.client.findUnique({ where: { id: clientId }, select: { id: true } }))) return jsonError("No existe ese alumno", 404)
  await prisma.attendanceContact.create({ data: { clientId, createdByName: guard.session.user?.name ?? null } })
  return NextResponse.json({ ok: true }, { status: 201 })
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
