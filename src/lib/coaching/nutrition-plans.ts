import { prisma } from "@/lib/prisma"
import { calendarYmd } from "@/lib/calendar"
import { UNASSIGNED_TRAINER } from "@/lib/trainers"
import { diffDaysYmd, todayYmd } from "./dates"

// Planes de nutrición (mensual, trimestral, semestral): cuándo empiezan y terminan, para verlos en
// Vencimientos → Nutrición igual que los programas de entrenamiento.

export { NUTRITION_TYPES, nutritionLabel, nutritionEndFrom, NUTRITION_EXPIRED_DAYS, type NutritionType } from "./nutrition-rules"
import { NUTRITION_EXPIRED_DAYS } from "./nutrition-rules"

export type NutritionRow = {
  planId: string
  clientId: string
  name: string
  trainer: string
  type: string
  start: string | null
  end: string
  daysLeft: number
  standby: boolean
}

/** El plan de nutrición más reciente de cada cliente (vigente o vencido hace ≤60 días). */
export async function getNutritionPlans(): Promise<NutritionRow[]> {
  const today = todayYmd()
  const plans = await prisma.nutritionPlan.findMany({
    orderBy: [{ nutritionEnd: "desc" }],
    select: { id: true, type: true, nutritionStart: true, nutritionEnd: true, client: { select: { id: true, firstName: true, lastName: true, trainer: true, isActive: true } } },
  })
  const seen = new Set<string>()
  const rows: NutritionRow[] = []
  for (const p of plans) {
    if (seen.has(p.client.id)) continue
    seen.add(p.client.id)
    const end = calendarYmd(p.nutritionEnd)
    const daysLeft = diffDaysYmd(end, today)
    if (daysLeft < -NUTRITION_EXPIRED_DAYS) continue
    rows.push({
      planId: p.id, clientId: p.client.id, name: `${p.client.firstName} ${p.client.lastName}`.replace(/\s+/g, " ").trim(),
      trainer: p.client.trainer ?? UNASSIGNED_TRAINER.name, type: p.type, start: p.nutritionStart ? calendarYmd(p.nutritionStart) : null, end, daysLeft, standby: !p.client.isActive,
    })
  }
  return rows.sort((a, b) => a.daysLeft - b.daysLeft)
}
