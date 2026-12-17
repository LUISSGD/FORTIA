import { NextResponse } from "next/server"
import { requireTrainer } from "@/lib/coaching/auth"
import { updateTrainingSession } from "@/lib/coaching/session-update"

type Ctx = { params: Promise<{ sessionId: string }> }

export async function PATCH(req: Request, { params }: Ctx) {
  const { error } = await requireTrainer()
  if (error) return error

  const { sessionId } = await params
  const r = await updateTrainingSession(sessionId, await req.json())
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status })
  return NextResponse.json(r.plan)
}
