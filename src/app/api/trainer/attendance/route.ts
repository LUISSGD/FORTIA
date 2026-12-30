import { NextResponse } from "next/server"
import { jsonError, requireTrainer } from "@/lib/coaching/auth"
import { setVisit } from "@/lib/coaching/attendance"

/** Marca (o desmarca) que un alumno vino al gimnasio un día. Body: { clientId, date, attended } */
export async function POST(request: Request) {
  const guard = await requireTrainer()
  if ("error" in guard) return guard.error
  const r = await setVisit(await request.json().catch(() => ({})), guard.session.user?.name ?? null)
  return "error" in r ? jsonError(r.error, r.status) : NextResponse.json(r)
}
