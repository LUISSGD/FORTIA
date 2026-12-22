import { NextResponse } from "next/server"
import { requireCoach, str } from "@/lib/coaching/auth"
import { saveClientPhone } from "@/lib/clients-directory"

/** Guarda el celular (WhatsApp) desde Coaching → Clientes. Body: { clientId, phone, force? }. 409 si ya está en otra ficha. */
export async function POST(request: Request) {
  const guard = await requireCoach()
  if ("error" in guard) return guard.error
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
  const r = await saveClientPhone(str(body.clientId) ?? "", str(body.phone) ?? "", body.force === true)
  if (!r.ok) return NextResponse.json({ error: r.error, existing: r.existing }, { status: r.status })
  return NextResponse.json({ ok: true, phone: r.phone })
}
