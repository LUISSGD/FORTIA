import Link from "next/link"
import { notFound } from "next/navigation"
import { differenceInYears } from "date-fns"
import { ChevronLeft, LayoutDashboard, Dumbbell, CheckSquare, MessageSquare, CalendarCheck } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { cn } from "@/lib/utils"
import { requireTrainerPage } from "@/lib/coaching/auth"
import { clientAchievements } from "@/lib/coaching/stats"
import { formatYmd, toYmd } from "@/lib/coaching/dates"
import { LEVELS, PROFILE_STATUS } from "@/lib/coaching/constants"
import { getPersonalTraining, membershipInfo, ptCounts, type MembershipInfo } from "@/lib/coaching/personal-training"
import { calendarYmd } from "@/lib/calendar"
import { trainingPlanName } from "@/lib/training-pricing"
import { Panel, Stat } from "@/components/coaching/kit"
import { withCoachErrors } from "@/components/coaching/withCoachErrors"
import TrainingTab from "@/components/coaching/client-tabs/TrainingTab"
import CheckInsTab from "@/components/coaching/client-tabs/CheckInsTab"
import ChatTab from "@/components/coaching/client-tabs/ChatTab"
import TrainerClientSessions from "./TrainerClientSessions"
import ProgramEndLine from "@/components/coaching/ProgramEndLine"
import NutritionChecksPanel from "@/components/clients/NutritionChecksPanel"
import { defaultPlanTime, reprogramFrom, sessionTime } from "@/lib/session-time"

export const dynamic = "force-dynamic"

const TABS = [
  ["summary", "Resumen", LayoutDashboard],
  ["training", "Entrenamiento", Dumbbell],
  ["checkins", "Check-ins", CheckSquare],
  ["chat", "Chat", MessageSquare],
  ["ep", "Clases EP", CalendarCheck],
] as const
type Tab = (typeof TABS)[number][0]

async function TrainerClientPage({ params, searchParams }: PageProps<"/trainer/clients/[id]">) {
  await requireTrainerPage()
  const { id } = await params
  const sp = await searchParams

  const trainingPlans = {
    where: { status: { in: ["ACTIVE", "PAUSED", "COMPLETED"] } },
    include: {
      sessions: { orderBy: [{ isRescheduled: "asc" as const }, { sessionNumber: "asc" as const }] },
      scheduleSlots: { orderBy: [{ dayOfWeek: "asc" as const }, { startTime: "asc" as const }] },
    },
    orderBy: { createdAt: "desc" as const },
    take: 8,
  }
  const client = await prisma.client.findUnique({
    where: { id },
    select: {
      id: true, firstName: true, lastName: true, phone: true, birthDate: true,
      membershipStart: true, membershipEnd: true, membershipPlan: { select: { name: true } },
      coachingProfile: true,
      trainingPlans,
      // Pareja: las clases EP están en el plan compartido de la ficha principal
      partnerOf: { select: { id: true, firstName: true, lastName: true, membershipStart: true, membershipEnd: true, membershipPlan: { select: { name: true } }, trainingPlans } },
      _count: { select: { coachMessages: { where: { channel: "COACHING", sender: "CLIENT", readAt: null } }, checkIns: { where: { reviewedAt: null } } } },
    },
  })
  if (!client) notFound()

  const epOwner = client.partnerOf ?? client
  // Paquete vigente; si ya terminó, el último completado (para ver las clases que se dieron)
  const plan = epOwner.trainingPlans.find((p) => p.status !== "COMPLETED") ?? epOwner.trainingPlans[0] ?? null
  const pastPlans = epOwner.trainingPlans.filter((p) => p !== plan && p.status === "COMPLETED")
  const tabs = TABS.filter(([k]) => k !== "ep" || plan)
  const tab: Tab = (tabs.find(([k]) => k === sp.tab)?.[0] ?? "summary") as Tab
  const badge: Partial<Record<Tab, number>> = { chat: client._count.coachMessages, checkins: client._count.checkIns }
  const profile = client.coachingProfile
  // Plan y fechas de la membresía (en parejas, los de la ficha principal). Sin plan de lista, el paquete EP.
  const membership = membershipInfo(epOwner)
  if (!membership.planName && plan) membership.planName = trainingPlanName(plan)
  const lastClass = plan?.sessions.map((s) => (s.scheduledDate ? calendarYmd(s.scheduledDate) : "")).sort().at(-1) || null

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto space-y-4">
      <div className="flex items-center gap-2">
        <Link href="/trainer/clients" className="p-1.5 rounded-lg hover:bg-gray-100" aria-label="Volver">
          <ChevronLeft className="h-4 w-4" />
        </Link>
        <div className="min-w-0">
          <h1 className="text-lg font-semibold text-gray-900 truncate">{client.firstName.trim()} {client.lastName.trim()}</h1>
          <p className="text-xs text-gray-400">
            {profile ? PROFILE_STATUS[profile.status] ?? profile.status : "Sin perfil de coaching"}
            {client.phone && ` · ${client.phone}`}
          </p>
        </div>
      </div>

      <nav className="flex gap-1 overflow-x-auto border-b border-gray-100 -mx-4 px-4 md:mx-0 md:px-0">
        {tabs.map(([k, label, Icon]) => (
          <Link
            key={k}
            href={`/trainer/clients/${client.id}?tab=${k}`}
            className={cn("shrink-0 flex items-center gap-1.5 px-3 py-2 text-sm border-b-2 -mb-px", tab === k ? "border-orange-500 text-orange-600 font-medium" : "border-transparent text-gray-500 hover:text-gray-800")}
          >
            <Icon className="h-4 w-4" />
            {label}
            {!!badge[k] && <span className="ml-0.5 rounded-full bg-orange-500 text-white text-[10px] px-1.5">{badge[k]}</span>}
          </Link>
        ))}
      </nav>

      {tab === "summary" && (
        <>
          <PlanCard membership={membership} ep={plan ? { ...ptCounts(plan, plan.sessions), lastClass } : null} epHref={`/trainer/clients/${client.id}?tab=ep`} />
          <SummaryTab clientId={client.id} profile={profile} birthDate={client.birthDate} />
        </>
      )}
      {tab === "training" && <TrainingTab clientId={client.id} basePath="/trainer" />}
      {tab === "checkins" && <CheckInsTab clientId={client.id} />}
      {tab === "chat" && <ChatTab clientId={client.id} />}
      {tab === "ep" && plan && (
        <div className="max-w-lg space-y-4">
          <PlanCard membership={membership} ep={null} />
          <div className="rounded-xl border border-gray-100 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-gray-500 uppercase">Clases del paquete</p>
              {plan.status === "COMPLETED" && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">✓ Paquete completado</span>}
            </div>
            <p className="text-xs text-gray-500">{trainingPlanName(plan)}</p>
            <div className="flex justify-between text-sm">
              <span className="text-gray-600">Clases</span>
              <span className="font-medium">{ptCounts(plan, plan.sessions).used} / {ptCounts(plan, plan.sessions).total} usadas</span>
            </div>
            <div className="w-full bg-gray-100 rounded-full h-1.5">
              <div className="bg-orange-400 h-1.5 rounded-full" style={{ width: `${Math.min(100, (ptCounts(plan, plan.sessions).used / ptCounts(plan, plan.sessions).total) * 100)}%` }} />
            </div>
            {plan.scheduleSlots.length > 0 && (
              <p className="text-xs text-gray-400">
                Horario: {plan.scheduleSlots.map((s) => `${["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"][s.dayOfWeek]} ${s.startTime.slice(0, 5)}`).join(", ")}
              </p>
            )}
          </div>
          <TrainerClientSessions
            clientId={epOwner.id}
            planId={plan.id}
            defaultTime={defaultPlanTime(plan.scheduleSlots)}
            sessions={plan.sessions.map((s) => ({
              sessionId: s.id,
              sessionNumber: s.sessionNumber,
              scheduledDate: s.scheduledDate ? s.scheduledDate.toISOString().slice(0, 10) : null,
              time: sessionTime({ startTime: s.startTime, scheduledYmd: s.scheduledDate ? s.scheduledDate.toISOString().slice(0, 10) : null }, plan.scheduleSlots),
              attended: s.attended,
              isRescheduled: s.isRescheduled,
              reprogFrom: reprogramFrom(s.notes),
            }))}
          />
          {pastPlans.length > 0 && (
            <details className="rounded-xl border border-gray-100 p-4">
              <summary className="cursor-pointer text-xs font-semibold uppercase text-gray-500">Paquetes anteriores ({pastPlans.length})</summary>
              <div className="mt-3 space-y-3">
                {pastPlans.map((p) => {
                  const done = p.sessions.filter((s) => s.attended === true).length
                  return (
                    <div key={p.id} className="space-y-1">
                      <p className="text-sm font-medium text-gray-800">{trainingPlanName(p)} <span className="text-xs font-normal text-gray-400">· {done}/{p.numPacks * p.clasesPerPack} asistidas</span></p>
                      <ul className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs text-gray-600">
                        {p.sessions.filter((s) => s.scheduledDate).map((s) => (
                          <li key={s.id}>
                            {s.attended === true ? "✅" : s.attended === false ? "❌" : "·"} S{s.sessionNumber} {s.scheduledDate!.toISOString().slice(0, 10).split("-").reverse().join("/")}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )
                })}
              </div>
            </details>
          )}
        </div>
      )}
    </div>
  )
}

const dmy = (ymd: string) => ymd.split("-").reverse().join("/")

/** Plan, inicio y vencimiento de la membresía (sin montos), con el avance de clases EP si tiene paquete. */
function PlanCard({ membership: m, ep, epHref }: { membership: MembershipInfo; ep: { used: number; total: number; lastClass: string | null } | null; epHref?: string }) {
  const days = m.daysLeft
  const badge =
    days === null ? null
    : days < 0 ? { text: `Venció hace ${-days} d`, cls: "bg-red-100 text-red-700" }
    : days === 0 ? { text: "Vence hoy", cls: "bg-red-100 text-red-700" }
    : { text: `${days} días`, cls: days <= 7 ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-700" }
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-2 max-w-lg">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-gray-900">📋 Plan y membresía</p>
        {badge && <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", badge.cls)}>{badge.text}</span>}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
        <dt className="text-gray-500">Plan</dt><dd className="text-right font-medium">{m.planName ?? "Sin plan"}</dd>
        <dt className="text-gray-500">Inicio</dt><dd className="text-right">{m.start ? dmy(m.start) : "—"}</dd>
        <dt className="text-gray-500">Vencimiento</dt><dd className="text-right font-semibold">{m.end ? dmy(m.end) : "—"}</dd>
        {ep && (
          <>
            <dt className="text-gray-500">Clases EP</dt><dd className="text-right">{Math.min(ep.used, ep.total)} de {ep.total} · quedan {Math.max(0, ep.total - ep.used)}</dd>
            {ep.lastClass && (<><dt className="text-gray-500">Última clase</dt><dd className="text-right">{dmy(ep.lastClass)}</dd></>)}
          </>
        )}
      </dl>
      {ep && epHref && (
        <Link href={epHref} className="block rounded-lg bg-orange-500 py-2 text-center text-sm font-semibold text-white hover:bg-orange-600">
          Ver clases EP →
        </Link>
      )}
    </div>
  )
}

type Profile = Awaited<ReturnType<typeof prisma.coachingProfile.findUnique>>

/** Resumen para el entrenador: datos de entrenamiento, sin pagos ni membresía. */
async function SummaryTab({ clientId, profile, birthDate }: { clientId: string; profile: Profile; birthDate: Date | null }) {
  const [program, lastWorkout, workouts7, { streak, totalWorkouts }, pt] = await Promise.all([
    prisma.program.findFirst({ where: { clientId, isActive: true, isTemplate: false }, include: { days: { orderBy: { order: "asc" }, select: { name: true } } } }),
    prisma.workoutLog.findFirst({ where: { clientId, completedAt: { not: null } }, orderBy: { startedAt: "desc" }, select: { date: true, dayName: true, rating: true, notes: true } }),
    prisma.workoutLog.count({ where: { clientId, completedAt: { not: null }, startedAt: { gte: new Date(Date.now() - 7 * 86400000) } } }),
    clientAchievements(clientId),
    getPersonalTraining(clientId),
  ])
  const age = birthDate ? differenceInYears(new Date(), birthDate) : null
  const nextPt = pt?.upcoming[0] ?? null

  return (
    <div className="grid lg:grid-cols-3 gap-4">
      <div className="space-y-4">
        <Panel title="Información">
          <dl className="grid grid-cols-2 gap-y-2 text-sm">
            <dt className="text-gray-500">Edad</dt><dd>{age ? `${age} años` : "—"}</dd>
            <dt className="text-gray-500">Objetivo</dt><dd>{profile?.goal ?? "—"}</dd>
            <dt className="text-gray-500">Nivel</dt><dd>{LEVELS[profile?.level ?? ""] ?? "—"}</dd>
            <dt className="text-gray-500">Días/semana</dt><dd>{profile?.trainingDays ?? "—"}</dd>
            <dt className="text-gray-500">Inicio</dt><dd>{profile ? formatYmd(toYmd(profile.startDate), true) : "—"}</dd>
          </dl>
          {profile?.injuries && <p className="mt-3 text-xs bg-red-50 text-red-700 rounded-lg p-2">⚠️ {profile.injuries}</p>}
          {profile?.coachNotes && <p className="mt-2 text-xs bg-gray-50 text-gray-700 rounded-lg p-2 whitespace-pre-wrap">📝 {profile.coachNotes}</p>}
        </Panel>
        <Panel title="🩺 Controles de nutrición">
          <NutritionChecksPanel clientId={clientId} trainerView />
        </Panel>
      </div>
      <div className="lg:col-span-2 space-y-4">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Stat label="Últimos 7 días" value={workouts7} hint={profile ? `de ${profile.trainingDays} sesiones` : "sesiones"} />
          <Stat label="Racha activa" value={`${streak} d`} tone="orange" />
          <Stat label="Entrenamientos" value={totalWorkouts} hint="totales" />
          <Stat label="Clases EP" value={pt ? `${pt.used}/${pt.total}` : "—"} hint={pt ? `quedan ${pt.remaining}` : "sin paquete"} />
        </div>
        <div className="grid md:grid-cols-2 gap-4">
          <Panel title="🏋️ Rutina actual" action={<Link href="?tab=training" className="text-xs text-orange-600">Ver →</Link>}>
            {program ? (
              <>
                <p className="text-sm font-medium">{program.name}</p>
                <p className="text-xs text-gray-500 mt-1">{program.days.map((d) => d.name).join(" · ")}</p>
                <ProgramEndLine program={program} />
              </>
            ) : (
              <p className="text-sm text-amber-600">Sin rutina asignada. Asígnale una en Entrenamiento.</p>
            )}
          </Panel>
          <Panel title="📅 Último entrenamiento">
            {lastWorkout ? (
              <>
                <p className="text-sm font-medium">{lastWorkout.dayName} · {formatYmd(lastWorkout.date, true)}{lastWorkout.rating ? ` · ${"⭐".repeat(lastWorkout.rating)}` : ""}</p>
                {lastWorkout.notes && <p className="text-xs text-gray-600 mt-1 bg-gray-50 rounded p-2">📝 {lastWorkout.notes}</p>}
              </>
            ) : (
              <p className="text-sm text-gray-500">Aún no registra entrenamientos en la app.</p>
            )}
            {nextPt && <p className="text-xs text-gray-500 mt-2">Próxima clase EP: {formatYmd(nextPt, true)}</p>}
          </Panel>
        </div>
      </div>
    </div>
  )
}

export default withCoachErrors("Cliente", TrainerClientPage)
