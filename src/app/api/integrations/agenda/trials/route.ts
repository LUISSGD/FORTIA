import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { botGuard } from "@/lib/integrations/bot"
import { parseTrialInput, serializeTrial } from "@/lib/coaching/trials"
import { syncLeadFromTrial } from "@/lib/coaching/leads"
import { normalizePhone } from "@/lib/phone"

export const dynamic = "force-dynamic"

const byName = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 40) : "Equipo") + " (Fortia Chats)"

/**
 * POST /api/integrations/agenda/trials — el equipo agenda una clase de prueba desde Fortia Chats.
 * Body: { firstName, lastName?, phone?, goal?, date, startTime, durationMin?, trainer?, notes?, by }
 * Igual que agendarla en la app: aparece en las agendas y crea/enlaza al interesado.
 */
export async function POST(req: Request) {
  const denied = botGuard(req)
  if (denied) return denied
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const rawPhone = typeof body.phone === "string" ? body.phone.trim() : ""
  const phone = rawPhone ? normalizePhone(rawPhone) : null
  if (rawPhone && !phone) return NextResponse.json({ error: "Celular no válido" }, { status: 400 })
  delete body.status // siempre nace agendada
  const r = parseTrialInput({ ...body, phone, email: null, dni: null })
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 })
  const trial = await prisma.trialClass.create({
    data: { ...(r.data as { firstName: string; trialDate: Date; startTime: string }), createdByName: byName(body.by) },
  })
  await syncLeadFromTrial(trial, { isNew: true })
  return NextResponse.json(serializeTrial(trial), { status: 201 })
}
