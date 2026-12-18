// Controles de nutrición: hallazgos y recomendación al entrenador (funciones puras, las usan el servidor y la pantalla).

/** Hallazgos frecuentes del control. alert = el entrenador debería mirarlo (afecta el entrenamiento). */
export const NUTRITION_FINDINGS = [
  { key: "MUSCLE_DOWN", label: "Bajó masa muscular", alert: true },
  { key: "FAT_UP", label: "Subió grasa corporal", alert: true },
  { key: "VISCERAL_UP", label: "Subió grasa visceral", alert: true },
  { key: "STALLED", label: "Estancado, sin cambios", alert: true },
  { key: "LOW_ENERGY", label: "Poca energía / fatiga", alert: true },
  { key: "LOW_ADHERENCE", label: "No sigue el plan de alimentación", alert: false },
  { key: "MUSCLE_UP", label: "Subió masa muscular", alert: false },
  { key: "FAT_DOWN", label: "Bajó grasa corporal", alert: false },
  { key: "WEIGHT_DOWN", label: "Bajó de peso", alert: false },
  { key: "WEIGHT_UP", label: "Subió de peso", alert: false },
] as const
export type NutritionFinding = (typeof NUTRITION_FINDINGS)[number]["key"]
export const findingLabel = (k: string) => NUTRITION_FINDINGS.find((f) => f.key === k)?.label ?? k
export const isAlertFinding = (k: string) => NUTRITION_FINDINGS.some((f) => f.key === k && f.alert)

/** Qué le recomienda la nutricionista al entrenador. */
export const TRAINING_ACTIONS = [
  { key: "MANTENER", label: "Mantener el entrenamiento", short: "Mantener" },
  { key: "AJUSTAR", label: "Revisar y ajustar la rutina", short: "Ajustar rutina" },
  { key: "CAMBIAR", label: "Cambiar la rutina", short: "Cambiar rutina" },
] as const
export type TrainingAction = (typeof TRAINING_ACTIONS)[number]["key"]
export const actionLabel = (k: string) => TRAINING_ACTIONS.find((a) => a.key === k)?.label ?? k
export const actionShort = (k: string) => TRAINING_ACTIONS.find((a) => a.key === k)?.short ?? k
/** Necesita que el entrenador lo revise: pide ajustar o cambiar la rutina y nadie lo marcó como revisado. */
export const needsTrainerReview = (c: { trainingAction: string; reviewedAt: string | Date | null }) => c.trainingAction !== "MANTENER" && !c.reviewedAt
/** Recomendación por defecto según los hallazgos marcados. */
export const suggestedAction = (findings: string[]): TrainingAction => (findings.some(isAlertFinding) ? "AJUSTAR" : "MANTENER")

/** Cambio de una medida respecto al control anterior, redondeado a 1 decimal ("+1.2", "-0.5"); null si falta alguna. */
export function delta(now: number | null | undefined, before: number | null | undefined): number | null {
  if (now == null || before == null) return null
  return Math.round((now - before) * 10) / 10
}
