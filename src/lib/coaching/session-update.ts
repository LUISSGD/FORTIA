import { prisma } from "@/lib/prisma"
import { planTrainer, recountPlan, syncMembershipWithTraining } from "@/lib/coaching/personal-training"
import { calendarDate, calendarYmd } from "@/lib/calendar"
import { parseStartTime, reprogramNotes, sessionTime } from "@/lib/session-time"

/**
 * Marca (asistió / no asistió / deshacer), mueve o reprograma una clase EP. La usan el panel del entrenador
 * (`/api/trainer/sessions/[id]`) y Fortia Chats (`/api/integrations/agenda/sessions/[id]`), con las mismas reglas:
 * la falta descuenta la clase, al marcar se guarda quién la dio y la membresía sigue a la última clase.
 * Body: { attended?: true | false | null, scheduledDate?: "YYYY-MM-DD" | null, startTime?: "HH:MM" | "" | null, reprogram?: true }
 */
export async function updateTrainingSession(sessionId: string, body: Record<string, unknown>) {
  const { attended, scheduledDate } = body as { attended?: boolean | null; scheduledDate?: string | null }
  const startTime = parseStartTime(body.startTime)
  if (body.startTime !== undefined && startTime === undefined) return { error: "Hora no válida", status: 400 } as const
  if (scheduledDate && !/^\d{4}-\d{2}-\d{2}$/.test(scheduledDate)) return { error: "Fecha no válida", status: 400 } as const
  if ("attended" in body && attended !== true && attended !== false && attended !== null) return { error: "Asistencia no válida", status: 400 } as const

  const trainingSession = await prisma.trainingSession.findUnique({ where: { id: sessionId } })
  if (!trainingSession) return { error: "Sesión no encontrada", status: 404 } as const

  const plan = await prisma.clientTrainingPlan.findUnique({ where: { id: trainingSession.planId }, include: { scheduleSlots: true } })
  if (!plan) return { error: "Plan no encontrado", status: 404 } as const

  // Reprogramó: se mueve la clase (queda pendiente) y se anota la fecha de la que venía
  const reprogram = body.reprogram === true
  if (reprogram && !scheduledDate) return { error: "Indica la nueva fecha", status: 400 } as const
  const oldYmd = trainingSession.scheduledDate ? calendarYmd(trainingSession.scheduledDate) : null
  const newNotes = reprogram
    ? reprogramNotes(trainingSession.notes, oldYmd, sessionTime({ startTime: trainingSession.startTime, scheduledYmd: oldYmd }, plan.scheduleSlots))
    : undefined

  const attendedProvided = "attended" in body
  const willAttend = attended === true

  await prisma.trainingSession.update({
    where: { id: sessionId },
    data: {
      attended: attendedProvided ? attended : undefined,
      // Quién dio la clase (para comisiones): el entrenador asignado al marcarla
      trainer: !attendedProvided ? undefined : attended === null ? null : await planTrainer(plan.id),
      completedAt: !attendedProvided ? undefined : willAttend ? new Date() : null,
      scheduledDate: scheduledDate !== undefined ? (scheduledDate ? calendarDate(scheduledDate) : null) : undefined,
      startTime,
      notes: newNotes,
    },
  })

  // Asistió o no asistió: la clase se descuenta igual (la falta se pierde)
  await recountPlan(prisma, plan.id)
  const updatedPlan = await prisma.clientTrainingPlan.findUniqueOrThrow({
    where: { id: plan.id },
    include: {
      sessions: { orderBy: [{ isRescheduled: "asc" }, { sessionNumber: "asc" }] },
      scheduleSlots: { orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }] },
    },
  })

  // Si se movió la fecha de una clase, el vencimiento de la membresía sigue a la última clase
  if (scheduledDate !== undefined) await syncMembershipWithTraining(plan.id)

  return { plan: updatedPlan } as const
}
