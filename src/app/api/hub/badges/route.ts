import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { getSessionModules } from "@/lib/staff-access-server"
import { badgeKeysFor, type BadgeKey, type HubRole } from "@/lib/hub"
import { addCalendarDays, calendarDate } from "@/lib/calendar"
import { todayYmd } from "@/lib/coaching/dates"
import { VISIBLE_SESSIONS } from "@/lib/coaching/personal-training"
import { getAttendanceBoard } from "@/lib/coaching/attendance"
import { getCollections } from "@/lib/finance/collections"

export const dynamic = "force-dynamic"

/**
 * Contadores de las tarjetas de "Inicio" en el celular. Solo calcula los de tarjetas que la persona tiene, y si uno falla
 * lo omite (la tarjeta se ve igual, sin número): la pantalla de inicio nunca se rompe por un contador.
 */
export async function GET() {
  const session = await auth()
  const role = session?.user?.role
  if (role !== "ADMIN" && role !== "USER" && role !== "TRAINER") return NextResponse.json({ error: "Sin permisos" }, { status: 403 })

  const modules = (await getSessionModules(session)) ?? []
  const wanted = new Set<BadgeKey>(badgeKeysFor(role as HubRole, modules))
  const hoy = todayYmd()

  const counters: Record<BadgeKey, () => Promise<number>> = {
    // Clases de hoy: personalizadas del día + clases de prueba agendadas
    agenda: async () => {
      const day = { gte: calendarDate(hoy), lt: calendarDate(addCalendarDays(hoy, 1)) }
      const [sessions, trials] = await Promise.all([
        prisma.trainingSession.count({ where: { scheduledDate: day, ...VISIBLE_SESSIONS } }),
        prisma.trialClass.count({ where: { trialDate: day, status: "SCHEDULED" } }),
      ])
      return sessions + trials
    },
    // Membresías que vencen en los próximos 7 días
    vencen: () => prisma.client.count({ where: { isActive: true, membershipEnd: { gte: calendarDate(hoy), lt: calendarDate(addCalendarDays(hoy, 8)) } } }),
    // A quién escribir hoy (la misma lista de Cobranza)
    cobranza: async () => (await getCollections()).items.length,
    // Alumnos en riesgo alto de no renovar a los que todavía no se les escribió
    riesgo: async () => (await getAttendanceBoard()).clients.filter((c) => c.level === "HIGH" && !c.contactedOn).length,
    // Interesados que todavía nadie contactó
    // Nuevos sin responder y los que ya vinieron a su clase de prueba y falta cerrar
    interesados: () => prisma.lead.count({ where: { OR: [{ stage: "NEW" }, { stage: "TRIAL", trial: { status: "ATTENDED" } }] } }),
  }

  const entries = await Promise.all(
    [...wanted].map(async (k) => {
      try {
        return [k, await counters[k]()] as const
      } catch (e) {
        console.error(`[hub/badges] ${k}:`, (e as Error).message)
        return null
      }
    }),
  )
  return NextResponse.json({ badges: Object.fromEntries(entries.filter((e): e is readonly [BadgeKey, number] => e !== null)), at: new Date().toISOString() })
}
