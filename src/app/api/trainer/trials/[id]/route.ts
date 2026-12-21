import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireTrainer, jsonError } from "@/lib/coaching/auth"
import { calendarYmd } from "@/lib/calendar"
import { matchTrialClient, parseTrialInput, serializeTrial } from "@/lib/coaching/trials"
import { releaseLeadOfTrial, syncLeadFromTrial } from "@/lib/coaching/leads"

type Ctx = { params: Promise<{ id: string }> }

/** Edita la clase de prueba o cambia su estado (asistió, no vino, cancelada). */
export async function PATCH(request: Request, { params }: Ctx) {
  const guard = await requireTrainer()
  if ("error" in guard) return guard.error
  const { id } = await params
  const r = parseTrialInput(await request.json(), true)
  if ("error" in r) return jsonError(r.error ?? "Datos inválidos")
  const exists = await prisma.trialClass.findUnique({ where: { id }, select: { id: true } })
  if (!exists) return jsonError("Clase de prueba no encontrada", 404)
  let trial = await prisma.trialClass.update({ where: { id }, data: r.data })
  // "Se inscribió": si ya tiene ficha de cliente, queda enlazada (si no, el admin la crea con "Crear su ficha")
  if (r.data.enrolled === true && !trial.clientId) {
    const recent = await prisma.client.findMany({ where: { createdAt: { gte: new Date(trial.trialDate.getTime() - 4 * 86_400_000) } }, select: { id: true, firstName: true, lastName: true, phone: true, createdAt: true } })
    const match = matchTrialClient({ ...trial, date: calendarYmd(trial.trialDate) }, recent.map((c) => ({ ...c, since: calendarYmd(c.createdAt) })))
    if (match) trial = await prisma.trialClass.update({ where: { id }, data: { clientId: match.id } })
  }
  await syncLeadFromTrial(trial)
  return NextResponse.json(serializeTrial(trial))
}

export async function DELETE(_request: Request, { params }: Ctx) {
  const guard = await requireTrainer()
  if ("error" in guard) return guard.error
  const { id } = await params
  await releaseLeadOfTrial(id)
  await prisma.trialClass.deleteMany({ where: { id } })
  return NextResponse.json({ ok: true })
}
