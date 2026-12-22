import { NextResponse } from "next/server"
import { getClientsDirectory, saveClientPhone } from "@/lib/clients-directory"
import { botGuard } from "@/lib/integrations/bot"

export const dynamic = "force-dynamic"

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "")

/**
 * GET /api/integrations/clients — todos los clientes con sus datos básicos, para la pantalla "👥 Clientes" de Fortia Chats.
 * Sin montos (la ven también los entrenadores). Mismos datos que Coaching → Clientes (`getClientsDirectory()`).
 */
export async function GET(req: Request) {
  const denied = botGuard(req)
  if (denied) return denied
  return NextResponse.json({ clients: await getClientsDirectory() })
}

/**
 * POST /api/integrations/clients — guarda el celular (WhatsApp) de un cliente desde Fortia Chats.
 * Body: { clientId, phone, by, force? }. Reglas en `saveClientPhone()`.
 */
export async function POST(req: Request) {
  const denied = botGuard(req)
  if (denied) return denied
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const r = await saveClientPhone(str(body.clientId), str(body.phone), body.force === true)
  if (!r.ok) return NextResponse.json({ error: r.error, ...(r.existing ? { existing: r.existing } : {}) }, { status: r.status })
  console.log(`[integrations/clients] celular actualizado por ${str(body.by).slice(0, 40) || "Fortia Chats"}`)
  return NextResponse.json({ ok: true, phone: r.phone })
}
