import { prisma } from "@/lib/prisma"

// Ajustes sueltos de la app (tabla AppSetting: clave → valor).

/** Cuándo se copiaron por última vez las rutinas de Harbiz a Fortia (lo guarda la revisión diaria). */
export const HARBIZ_SYNC_AT = "harbiz_sync_at"

export async function getSetting(key: string): Promise<{ value: string; updatedAt: Date } | null> {
  // Si la tabla todavía no existe (antes de migrar), la pantalla sigue funcionando sin el dato
  return prisma.appSetting.findUnique({ where: { key } }).catch(() => null)
}

export async function setSetting(key: string, value: string) {
  return prisma.appSetting.upsert({ where: { key }, create: { key, value }, update: { value } })
}

/** "lun 14/12, 11:40 a. m." en hora de Lima. */
export function limaStamp(d: Date) {
  const parts = new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", weekday: "short", day: "2-digit", month: "2-digit", hour: "numeric", minute: "2-digit", hour12: true }).formatToParts(d)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ""
  return `${get("weekday").replace(".", "")} ${get("day")}/${get("month")}, ${get("hour")}:${get("minute")} ${get("dayPeriod").replace(/\s/g, " ")}`
}

/** Fichas repetidas de una misma persona: id de la ficha antigua → id de la ficha que usa hoy. */
export const SAME_PERSON_KEY = "same_person"
export async function getSamePerson(): Promise<(clientId: string) => string> {
  const s = await getSetting(SAME_PERSON_KEY)
  let map: Record<string, string> = {}
  try { map = s ? JSON.parse(s.value) : {} } catch { /* sin enlaces */ }
  return (id) => map[id] ?? id
}
