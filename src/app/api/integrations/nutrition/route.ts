import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getNutritionPlans } from "@/lib/coaching/nutrition-plans"
import { botGuard } from "@/lib/integrations/bot"

export const dynamic = "force-dynamic"

/**
 * GET /api/integrations/nutrition — planes de nutrición por fecha de fin, para la pestaña "Nutrición" de
 * "Programas por vencer" en Fortia Chats (bandeja del bot). Mismos datos que Vencimientos → Nutrición:
 * el plan más reciente de cada cliente (vigente o vencido hace ≤60 días), con el celular para abrir su chat.
 */
export async function GET(req: Request) {
  const denied = botGuard(req)
  if (denied) return denied

  const plans = await getNutritionPlans()
  const phones = await prisma.client.findMany({
    where: { id: { in: plans.map((p) => p.clientId) } },
    select: { id: true, phone: true },
  })
  const phoneById = new Map(phones.map((c) => [c.id, c.phone]))

  return NextResponse.json({
    plans: plans.map((p) => ({
      name: p.name,
      phone: phoneById.get(p.clientId) ?? null,
      trainer: p.trainer,
      type: p.type,
      start: p.start,
      end: p.end,
      daysLeft: p.daysLeft,
      standby: p.standby,
    })),
  })
}
