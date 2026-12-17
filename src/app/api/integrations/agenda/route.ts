import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { botGuard, isYmd } from "@/lib/integrations/bot"
import { calendarDate, calendarYmd } from "@/lib/calendar"
import { addDaysYmd, todayYmd } from "@/lib/coaching/dates"
import { ptCounts, VISIBLE_SESSIONS } from "@/lib/coaching/personal-training"
import { reprogramFrom, sessionTime } from "@/lib/session-time"
import { trialsBetween } from "@/lib/coaching/trials"
import { TRAINERS } from "@/lib/trainers"

export const dynamic = "force-dynamic"

const person = { id: true, firstName: true, lastName: true, phone: true } as const
const fullName = (c: { firstName: string; lastName: string }) => `${c.firstName.trim()} ${c.lastName.trim()}`.trim()

/**
 * GET /api/integrations/agenda?from=YYYY-MM-DD&to=YYYY-MM-DD — agenda coaching para Fortia Chats (bandeja del bot):
 * clases personalizadas (EP) con su hora, número de clase y asistencia, y clases de prueba (sin las canceladas).
 * Mismas clases que la agenda y "Hoy" de la app (VISIBLE_SESSIONS). Sin fechas = hoy; máximo 31 días.
 */
export async function GET(req: Request) {
  const denied = botGuard(req)
  if (denied) return denied
  const sp = new URL(req.url).searchParams
  const from = isYmd(sp.get("from")) ? sp.get("from")! : todayYmd()
  let to = isYmd(sp.get("to")) ? sp.get("to")! : from
  if (to < from) to = from
  if (to > addDaysYmd(from, 30)) to = addDaysYmd(from, 30)

  const [sessions, trials] = await Promise.all([
    prisma.trainingSession.findMany({
      where: { scheduledDate: { gte: calendarDate(from), lte: calendarDate(to) }, ...VISIBLE_SESSIONS },
      include: {
        plan: {
          select: {
            numPacks: true, clasesPerPack: true,
            sessions: { select: { attended: true, completedAt: true, isRescheduled: true } },
            scheduleSlots: { select: { dayOfWeek: true, startTime: true } },
            client: { select: { ...person, trainer: true, partner: { select: person } } },
          },
        },
      },
    }),
    trialsBetween(from, to),
  ])

  const rows = sessions
    .map((s) => {
      const date = calendarYmd(s.scheduledDate!)
      const { total, remaining } = ptCounts(s.plan, s.plan.sessions)
      const c = s.plan.client
      return {
        id: s.id,
        date,
        time: sessionTime({ startTime: s.startTime, scheduledYmd: date }, s.plan.scheduleSlots),
        number: s.sessionNumber,
        total,
        remaining,
        attended: s.attended ?? (s.completedAt ? true : null),
        trainer: c.trainer,
        reprogramFrom: reprogramFrom(s.notes),
        clients: [c, ...(c.partner ? [c.partner] : [])].map((p) => ({ id: p.id, name: fullName(p), phone: p.phone })),
      }
    })
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "99").localeCompare(b.time ?? "99"))

  return NextResponse.json({ from, to, today: todayYmd(), trainers: TRAINERS.map((t) => t.name), sessions: rows, trials })
}
