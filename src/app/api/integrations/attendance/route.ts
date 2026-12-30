import { NextResponse } from "next/server"
import { getMarkList, markableDay, setVisit } from "@/lib/coaching/attendance"
import { todayYmd } from "@/lib/coaching/dates"
import { botGuard } from "@/lib/integrations/bot"

export const dynamic = "force-dynamic"

/** GET /api/integrations/attendance?date=YYYY-MM-DD — lista para marcar quién vino, para "🙋 Asistencia" de Fortia Chats. */
export async function GET(req: Request) {
  const denied = botGuard(req)
  if (denied) return denied
  return NextResponse.json(await getMarkList(markableDay(new URL(req.url).searchParams.get("date")) ?? todayYmd()))
}

/** POST { clientId, date, attended, by } — marca o desmarca. Mismas reglas que la app (`setVisit()`). */
export async function POST(req: Request) {
  const denied = botGuard(req)
  if (denied) return denied
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const r = await setVisit(body, typeof body.by === "string" && body.by.trim() ? `${body.by.trim().slice(0, 40)} (Fortia Chats)` : "Fortia Chats")
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r)
}
