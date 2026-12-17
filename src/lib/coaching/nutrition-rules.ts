// Planes de nutrición: tipos y cálculo de fechas (funciones puras, las usan el servidor y la pantalla).

export const NUTRITION_TYPES = [
  { key: "MENSUAL", label: "Mensual", months: 1 },
  { key: "TRIMESTRAL", label: "Trimestral", months: 3 },
  { key: "SEMESTRAL", label: "Semestral", months: 6 },
] as const
export type NutritionType = (typeof NUTRITION_TYPES)[number]["key"]
export const nutritionLabel = (t: string) => NUTRITION_TYPES.find((x) => x.key === t)?.label ?? t
/** Vencidos que se siguen mostrando durante estos días. */
export const NUTRITION_EXPIRED_DAYS = 60

/** Último día de un plan que empieza en `start` y dura `months` meses (el día anterior al mismo día del mes final). */
export function nutritionEndFrom(start: string, months: number): string {
  const [y, m, d] = start.split("-").map(Number)
  const end = new Date(Date.UTC(y, m - 1 + months, d, 12))
  end.setUTCDate(end.getUTCDate() - 1)
  return end.toISOString().slice(0, 10)
}
