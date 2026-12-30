import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { jsonError, requireTrainer, str } from "@/lib/coaching/auth"
import { MARK_BACK_DAYS, markableDay } from "@/lib/coaching/attendance"

/** Marca (o desmarca) que un alumno vino al gimnasio un día. Body: { clientId, date, attended } */
export async function POST(request: Request) {
  const guard = await requireTrainer()
  if ("error" in guard) return guard.error
  const body = await request.json().catch(() => ({}))
  const clientId = str(body.clientId)
  const date = markableDay(body.date)
  if (!clientId || typeof body.attended !== "boolean") return jsonError("Datos inválidos")
  if (!date) return jsonError(`Solo se puede marcar hoy o hasta ${MARK_BACK_DAYS} días atrás`)

  if (!body.attended) {
    await prisma.gymVisit.deleteMany({ where: { clientId, date } })
    return NextResponse.json({ ok: true })
  }
  const client = await prisma.client.findUnique({ where: { id: clientId }, select: { id: true } })
  if (!client) return jsonError("No existe ese alumno", 404)
  // Si dos entrenadores lo marcan a la vez, queda una sola visita
  await prisma.gymVisit.createMany({ data: [{ clientId, date, markedByName: guard.session.user?.name ?? null }], skipDuplicates: true })
  return NextResponse.json({ ok: true })
}
