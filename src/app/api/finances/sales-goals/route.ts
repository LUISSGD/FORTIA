import { NextResponse } from "next/server"
import { requireCoach } from "@/lib/coaching/auth"
import { setSetting } from "@/lib/app-settings"
import { parseGoals, SALES_GOALS_KEY } from "@/lib/finance/sales-goals"

/** Metas del equipo de ventas (solo el administrador las cambia). */
export async function POST(req: Request) {
  const guard = await requireCoach()
  if ("error" in guard) return guard.error
  const goals = parseGoals(await req.json().catch(() => null))
  await setSetting(SALES_GOALS_KEY, JSON.stringify(goals))
  return NextResponse.json({ goals })
}
