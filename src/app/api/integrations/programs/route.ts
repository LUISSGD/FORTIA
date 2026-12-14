import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getClientsOverview } from "@/lib/coaching/stats"
import { botGuard } from "@/lib/integrations/bot"
import { getSetting, HARBIZ_SYNC_AT } from "@/lib/app-settings"

export const dynamic = "force-dynamic"

/**
 * GET /api/integrations/programs?days=30 — rutinas (programas) terminadas o por terminar, para la pantalla
 * "Programas por vencer" de Fortia Chats (bandeja del bot). Mismas reglas que Vencimientos → Programas:
 * solo clientes con membresía vigente y que no están en stand-by. Devuelve los que no tienen rutina vigente
 * (terminó o sin programa) y los que terminan en los próximos `days` días.
 * `syncedAt`: cuándo se leyó Harbiz por última vez (la tarea diaria de las 11 a. m. lo guarda; null si nunca). Es el dato para
 *   "Rutinas actualizadas por última vez". `schedule` describe cada cuánto se copian.
 * `updatedAt`: última vez que cambió una rutina de cliente en Fortia (copias de Harbiz o ediciones).
 */
export async function GET(req: Request) {
  const denied = botGuard(req)
  if (denied) return denied
  const days = Math.max(1, Math.min(90, Math.trunc(Number(new URL(req.url).searchParams.get("days") ?? 30)) || 30))

  const [all, last, sync] = await Promise.all([
    getClientsOverview(),
    prisma.program.aggregate({ where: { isTemplate: false, clientId: { not: null } }, _max: { updatedAt: true, createdAt: true } }),
    getSetting(HARBIZ_SYNC_AT),
  ])
  const rows = all
    .filter((c) => c.status !== "STANDBY" && c.membership.daysLeft !== null && c.membership.daysLeft >= 0)
    .map((c) => ({
      name: c.name,
      phone: c.phone,
      trainer: c.trainer,
      program: c.program?.name ?? null,
      programEnd: c.program?.end ?? null,
      daysLeft: c.program?.daysLeft ?? null,
      membershipEnd: c.membership.end,
    }))
    .filter((r) => r.daysLeft === null || r.daysLeft <= days)
    .sort((a, b) => (a.daysLeft ?? -9999) - (b.daysLeft ?? -9999))

  return NextResponse.json({
    days,
    syncedAt: sync?.value ?? null,
    schedule: "Se copian de Harbiz todos los días a las 11 a. m.",
    updatedAt: last._max.updatedAt?.toISOString() ?? null,
    lastNewProgramAt: last._max.createdAt?.toISOString() ?? null,
    clients: rows,
  })
}
