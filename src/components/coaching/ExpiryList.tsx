import Link from "next/link"
import { ChevronRight } from "lucide-react"
import { getClientsOverview, type ClientOverview } from "@/lib/coaching/stats"
import { formatYmdLong } from "@/lib/coaching/dates"
import { cn, whatsappUrl } from "@/lib/utils"
import { programEndLabel } from "@/lib/coaching/program-dates"
import { TRAINERS, UNASSIGNED_TRAINER, trainerStyle } from "@/lib/trainers"
import { getSetting, HARBIZ_SYNC_AT, limaStamp } from "@/lib/app-settings"
import { getNutritionPlans, nutritionLabel, type NutritionRow } from "@/lib/coaching/nutrition-plans"
import { getNutritionChecks, actionShort, findingLabel } from "@/lib/coaching/nutrition-checks"

const ddmm = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`

/** Mensaje para el grupo de WhatsApp del equipo: quién está sin rutina y a quién se le acaba esta semana, por entrenador. */
// Sin emojis: WhatsApp de escritorio los cambia por "�" cuando llegan por el enlace wa.me.
function teamMessage(none: ClientOverview[], week: ClientOverview[], trainers: string[], syncedAt: string | null) {
  const byTrainer = (list: ClientOverview[], line: (c: ClientOverview) => string) =>
    trainers.map((t) => ({ t, rows: list.filter((c) => c.trainer === t) })).filter((g) => g.rows.length).map((g) => `*${g.t}:* ${g.rows.map(line).join(", ")}`)
  return [
    "*FORTIA · RUTINAS PENDIENTES*",
    syncedAt ? `Actualizado al ${syncedAt} (rutinas leídas de Harbiz).` : null,
    "",
    "*URGENTE:* la rutina es parte fundamental de nuestro servicio. Ningún alumno con membresía vigente puede quedarse sin rutina.",
    "",
    `*SIN RUTINA (${none.length}):*`,
    ...(none.length ? byTrainer(none, (c) => c.name.replace(/\s+/g, " ").trim()) : ["Ninguno"]),
    "",
    `*SE LES ACABA EN LOS PRÓXIMOS 7 DÍAS (${week.length}):*`,
    ...(week.length ? byTrainer(week, (c) => `${c.name.replace(/\s+/g, " ").trim()} (${ddmm(c.program!.end!)})`) : ["Ninguno"]),
    "",
    "Por favor, carguen hoy las rutinas en Harbiz.",
  ].filter((l) => l !== null).join("\n")
}

// Vencimientos ordenados por fecha, pensado para el celular: membresías (pago) o
// programas de entrenamiento (duración que define el coach).

type Group = { key: string; title: string; tone: string; rows: ClientOverview[] }
export type ExpiryKind = "memberships" | "programs" | "nutrition"
const TABS = [["memberships", "Membresías"], ["programs", "Programas"], ["nutrition", "Nutrición"]] as const

/** Fecha que se ordena en cada vista: fin de membresía o fin del programa activo. */
function expiry(c: ClientOverview, kind: ExpiryKind): { daysLeft: number | null; end: string | null; label: string } {
  if (kind === "programs") return { daysLeft: c.program?.daysLeft ?? null, end: c.program?.end ?? null, label: c.program?.name ?? "Sin programa asignado" }
  return { daysLeft: c.membership.daysLeft, end: c.membership.end, label: c.membership.planName ?? "Sin plan" }
}

const waLink = (c: ClientOverview, text: string) => whatsappUrl(c.phone, text)

function whenLabel(days: number) {
  if (days === 0) return "Vence hoy"
  if (days === 1) return "Vence mañana"
  if (days > 0) return `En ${days} días`
  if (days === -1) return "Venció ayer"
  return `Venció hace ${-days} días`
}

/** basePath: "/coaching" (admin, con saldos) o "/trainer" (entrenador, sin montos). */
export default async function ExpiryList({ basePath, showStandby, kind = "memberships", trainer = null }: { basePath: "/coaching" | "/trainer"; showStandby: boolean; kind?: ExpiryKind; trainer?: string | null }) {
  const isAdmin = basePath === "/coaching"
  const programs = kind === "programs"
  const self = `${basePath}/vencimientos`
  const query = (k: ExpiryKind, standby: boolean, t: string | null = trainer) => {
    const qs = [k === "programs" && "ver=programas", k === "nutrition" && "ver=nutricion", standby && "standby=1", t && `entrenador=${encodeURIComponent(t)}`].filter(Boolean).join("&")
    return qs ? `${self}?${qs}` : self
  }
  if (kind === "nutrition") return <NutritionExpiry basePath={basePath} trainer={trainer} tabs={TABS.map(([k, label]) => ({ key: k, label, href: query(k, showStandby) }))} self={self} />
  const all = await getClientsOverview()
  // Programas: solo quien tiene la membresía vigente (lo que importa es que tenga rutina mientras paga).
  // Los programas se copian de Harbiz cada día, así que esta vista refleja lo que ve el alumno allá.
  const base = all.filter((c) => (showStandby ? true : c.status !== "STANDBY") && (!programs || (c.membership.daysLeft !== null && c.membership.daysLeft >= 0)))
  // Filtro por entrenador (para mandarle a cada uno solo sus alumnos)
  const trainerNames = [...TRAINERS.map((t) => t.name as string), UNASSIGNED_TRAINER.name]
  // "-Piero" = todos menos los de Piero (para mandar un pantallazo sin sus alumnos)
  const options: (string | null)[] = [null, ...trainerNames, "-Piero"]
  const selected = trainer && options.includes(trainer) ? trainer : null
  const match = (t: string | null) => (c: { trainer: string }) => !t || (t.startsWith("-") ? c.trainer !== t.slice(1) : c.trainer === t)
  const clients = base.filter(match(selected))

  const days = (c: ClientOverview) => expiry(c, kind).daysLeft
  const dated = clients.filter((c) => days(c) !== null)
  const byDate = (a: ClientOverview, b: ClientOverview) => days(a)! - days(b)!
  const groups: Group[] = programs ? [
    { key: "expired", title: "Sin rutina vigente", tone: "text-red-600", rows: [...dated.filter((c) => days(c)! < 0).sort((a, b) => byDate(b, a)), ...clients.filter((c) => days(c) === null)] },
    { key: "week", title: "Terminan en los próximos 7 días", tone: "text-orange-600", rows: dated.filter((c) => days(c)! >= 0 && days(c)! <= 7).sort(byDate) },
    { key: "month", title: "Terminan en 8 a 30 días", tone: "text-amber-600", rows: dated.filter((c) => days(c)! > 7 && days(c)! <= 30).sort(byDate) },
    { key: "later", title: "Más de 30 días", tone: "text-emerald-600", rows: dated.filter((c) => days(c)! > 30).sort(byDate) },
  ] : [
    { key: "expired", title: programs ? "Terminados" : "Vencidos", tone: "text-red-600", rows: dated.filter((c) => days(c)! < 0).sort((a, b) => byDate(b, a)) },
    { key: "week", title: programs ? "Terminan en los próximos 7 días" : "Vencen en los próximos 7 días", tone: "text-orange-600", rows: dated.filter((c) => days(c)! >= 0 && days(c)! <= 7).sort(byDate) },
    { key: "month", title: programs ? "Terminan en 8 a 30 días" : "Vencen en 8 a 30 días", tone: "text-amber-600", rows: dated.filter((c) => days(c)! > 7 && days(c)! <= 30).sort(byDate) },
    { key: "later", title: "Más de 30 días", tone: "text-emerald-600", rows: dated.filter((c) => days(c)! > 30).sort(byDate) },
    { key: "none", title: programs ? "Sin programa o sin fecha" : "Sin fecha de vencimiento", tone: "text-gray-500", rows: clients.filter((c) => days(c) === null) },
  ]
  // Mensaje al grupo del equipo (solo en Programas y para el administrador)
  const sync = programs && isAdmin ? await getSetting(HARBIZ_SYNC_AT) : null
  const syncedAt = sync ? limaStamp(new Date(sync.value)) : null
  const groupUrl = programs && isAdmin ? `https://wa.me/?text=${encodeURIComponent(teamMessage(groups[0].rows, groups[1].rows, trainerNames, syncedAt))}` : null
  const balances = !isAdmin || programs ? [] : clients
    .filter((c) => c.pendingBalance)
    .sort((a, b) => (a.pendingBalance!.dueDate ?? "9999").localeCompare(b.pendingBalance!.dueDate ?? "9999"))

  return (
    <div className={cn("max-w-2xl mx-auto space-y-4", isAdmin ? "pb-20" : "p-4")}>
      <div>
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-xl font-bold">Vencimientos</h1>
          {isAdmin && <Link href="/finances/cobranza" className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">Cobranza de hoy →</Link>}
        </div>
        <p className="text-sm text-gray-500">
          {groups[0].rows.length} {programs ? "sin rutina" : "vencidos"} · {groups[1].rows.length} esta semana · {groups[2].rows.length} este mes
        </p>
        {programs && <p className="text-xs text-gray-400">Solo clientes con membresía vigente. Las rutinas se copian de Harbiz cada día{syncedAt ? ` · última actualización: ${syncedAt}` : ""}.</p>}
        {groupUrl && (
          <a href={groupUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700">
            Enviar al grupo de WhatsApp
          </a>
        )}
        {groupUrl && <p className="mt-1 text-[11px] text-gray-400">Se abre WhatsApp con el mensaje listo: elige el grupo “Fortia Ventas” y envíalo. Usa los filtros de arriba (p. ej. “Ocultar Piero”) para mandar solo una parte.</p>}
      </div>

      <div className="grid grid-cols-3 rounded-lg bg-gray-100 p-1 text-sm">
        {TABS.map(([k, label]) => (
          <Link key={k} href={query(k, showStandby)} className={cn("rounded-md py-1.5 text-center", kind === k ? "bg-white font-semibold text-gray-900 shadow-sm" : "text-gray-500")}>
            {label}
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap gap-1.5" aria-label="Filtrar por entrenador">
        {options.map((t) => {
          const n = base.filter(match(t)).length
          const on = selected === t
          return (
            <Link key={t ?? "all"} href={query(kind, showStandby, t)} className={cn("rounded-full px-3 py-1 text-xs font-medium", on ? "bg-gray-900 text-white" : cn("bg-white ring-1 ring-gray-200", t && !t.startsWith("-") ? trainerStyle(t).text : "text-gray-600"))}>
              {t === null ? "Todos" : t.startsWith("-") ? `Ocultar ${t.slice(1)}` : t} <span className="tabular-nums opacity-70">{n}</span>
            </Link>
          )
        })}
      </div>

      <div className="flex gap-2 overflow-x-auto -mx-1 px-1 pb-1">
        {groups.filter((g) => g.rows.length).map((g) => (
          <a key={g.key} href={`#${g.key}`} className="shrink-0 rounded-full border border-gray-200 bg-white px-3 py-1 text-xs text-gray-700">
            {g.title.replace(/^(Vencen|Terminan) en (los próximos )?/, "")} <b>{g.rows.length}</b>
          </a>
        ))}
        <Link
          href={query(kind, !showStandby)}
          className={cn("shrink-0 rounded-full border px-3 py-1 text-xs", showStandby ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 bg-white text-gray-500")}
        >
          {showStandby ? "✓ Con stand-by" : "+ Incluir stand-by"}
        </Link>
      </div>

      {balances.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-bold text-red-600">Saldos por cobrar · {balances.length}</h2>
          <ul className="rounded-xl border border-gray-200 bg-white divide-y divide-gray-100">
            {balances.map((c) => {
              const b = c.pendingBalance!
              return (
                <li key={c.id} className="flex items-center gap-3 px-3 py-2.5">
                  <Link href={`/coaching/clients/${c.id}?tab=payments`} className="flex-1 min-w-0">
                    <p className="font-semibold text-sm text-gray-900 truncate">{c.name}</p>
                    <p className={cn("text-xs", b.overdueDays > 0 ? "text-red-600" : "text-amber-700")}>
                      S/ {b.amount.toLocaleString("es-PE")}{b.dueDate ? ` · ${b.overdueDays > 0 ? "venció" : "vence"} ${formatYmdLong(b.dueDate)}` : ""}
                    </p>
                  </Link>
                  {c.phone && (
                    <a href={waLink(c, `¡Hola ${c.firstName}! Te escribo para recordarte el saldo pendiente de S/ ${b.amount} de tu plan en FORTIA 💪`)} target="_blank" rel="noreferrer" className="shrink-0 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700">
                      WhatsApp
                    </a>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {groups.filter((g) => g.rows.length).map((g) => (
        <section key={g.key} id={g.key} className="space-y-2 scroll-mt-20">
          <h2 className={cn("text-sm font-bold", g.tone)}>{g.title} · {g.rows.length}</h2>
          <ul className="rounded-xl border border-gray-200 bg-white divide-y divide-gray-100">
            {g.rows.map((c) => {
              const m = expiry(c, kind)
              const days = m.daysLeft
              const href = programs
                ? `${basePath}/clients/${c.id}?tab=training`
                : isAdmin ? `/coaching/clients/${c.id}?tab=membership` : `/trainer/clients/${c.id}?tab=ep`
              return (
                <li key={c.id} className="flex items-center gap-3 px-3 py-2.5">
                  <Link href={href} className="flex-1 min-w-0">
                    <p className="font-semibold text-sm text-gray-900 truncate">
                      {c.name}
                      {c.status === "STANDBY" && <span className="ml-1.5 text-[10px] font-normal text-gray-400">stand-by</span>}
                      {c.status === "PAUSED" && <span className="ml-1.5 text-[10px] font-normal text-gray-400">pausado</span>}
                    </p>
                    <p className="text-xs text-gray-500 truncate">{(!selected || selected.startsWith("-")) && <span className={trainerStyle(c.trainer).text}>{c.trainer} · </span>}{m.label}</p>
                    {m.end && days !== null ? (
                      <p className={cn("text-xs font-medium", g.tone)}>
                        {formatYmdLong(m.end)} · {programs ? programEndLabel(days) : whenLabel(days)}
                      </p>
                    ) : programs && <p className={cn("text-xs font-medium", g.tone)}>Sin programa asignado</p>}
                    {programs && c.membership.end && <p className="text-[11px] text-gray-400">Membresía hasta {formatYmdLong(c.membership.end)}</p>}
                  </Link>
                  {!programs && c.phone && days !== null && days <= 30 && (
                    <a
                      href={waLink(c, days < 0
                        ? `¡Hola ${c.firstName}! Tu plan en FORTIA venció el ${formatYmdLong(m.end!).toLowerCase()}. ¿Te ayudo a renovarlo? 💪`
                        : `¡Hola ${c.firstName}! Te recuerdo que tu plan en FORTIA vence el ${formatYmdLong(m.end!).toLowerCase()}. ¿Coordinamos la renovación? 💪`)}
                      target="_blank"
                      rel="noreferrer"
                      className="shrink-0 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700"
                    >
                      WhatsApp
                    </a>
                  )}
                  <ChevronRight className="h-4 w-4 shrink-0 text-gray-300" />
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

/** Vencimientos → Nutrición: planes de nutrición (mensual, trimestral, semestral) por fecha de fin. */
async function NutritionExpiry({ basePath, trainer, tabs, self }: { basePath: "/coaching" | "/trainer"; trainer: string | null; tabs: { key: string; label: string; href: string }[]; self: string }) {
  const all = await getNutritionPlans()
  const trainerNames = [...TRAINERS.map((t) => t.name as string), UNASSIGNED_TRAINER.name]
  const selected = trainer && trainerNames.includes(trainer) ? trainer : null
  const checks = await getNutritionChecks(all.map((r) => r.clientId))
  const toReview = all.filter((r) => checks.get(r.clientId)?.[0]?.needsReview)
  const rows = all.filter((r) => !selected || r.trainer === selected)
  const groups: { key: string; title: string; tone: string; rows: NutritionRow[] }[] = [
    { key: "expired", title: "Terminaron", tone: "text-red-600", rows: rows.filter((r) => r.daysLeft < 0) },
    { key: "week", title: "Terminan en los próximos 7 días", tone: "text-orange-600", rows: rows.filter((r) => r.daysLeft >= 0 && r.daysLeft <= 7) },
    { key: "month", title: "Terminan en 8 a 30 días", tone: "text-amber-600", rows: rows.filter((r) => r.daysLeft > 7 && r.daysLeft <= 30) },
    { key: "later", title: "Más de 30 días", tone: "text-emerald-600", rows: rows.filter((r) => r.daysLeft > 30) },
  ]
  const when = (d: number) => (d < 0 ? `Terminó hace ${-d} ${d === -1 ? "día" : "días"}` : d === 0 ? "Termina hoy" : `Termina en ${d} ${d === 1 ? "día" : "días"}`)
  return (
    <div className={cn("max-w-2xl mx-auto space-y-4", basePath === "/coaching" ? "pb-20" : "p-4")}>
      <div>
        <h1 className="text-xl font-bold">Vencimientos</h1>
        <p className="text-sm text-gray-500">{groups[0].rows.length} terminaron · {groups[1].rows.length} esta semana · {groups[2].rows.length} este mes</p>
        <p className="text-xs text-gray-400">Planes de nutrición. Se registran y renuevan en la ficha del alumno → Plan y membresía → Plan de nutrición.</p>
        {toReview.length > 0 && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs font-medium text-amber-800">⚠️ {toReview.length} {toReview.length === 1 ? "alumno tiene" : "alumnos tienen"} un control de nutrición que pide revisar la rutina: {toReview.map((r) => r.name).join(", ")}.</p>}
      </div>
      <div className="grid grid-cols-3 rounded-lg bg-gray-100 p-1 text-sm">
        {tabs.map((t) => (
          <Link key={t.key} href={t.href} className={cn("rounded-md py-1.5 text-center", t.key === "nutrition" ? "bg-white font-semibold text-gray-900 shadow-sm" : "text-gray-500")}>{t.label}</Link>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5" aria-label="Filtrar por entrenador">
        {[null, ...trainerNames].map((t) => (
          <Link key={t ?? "all"} href={t ? `${self}?ver=nutricion&entrenador=${encodeURIComponent(t)}` : `${self}?ver=nutricion`} className={cn("rounded-full px-3 py-1 text-xs font-medium", selected === t ? "bg-gray-900 text-white" : cn("bg-white ring-1 ring-gray-200", t ? trainerStyle(t).text : "text-gray-600"))}>
            {t ?? "Todos"} <span className="tabular-nums opacity-70">{t ? all.filter((r) => r.trainer === t).length : all.length}</span>
          </Link>
        ))}
      </div>
      {rows.length === 0 && <p className="rounded-xl border border-gray-200 bg-white p-6 text-center text-sm text-gray-400">No hay planes de nutrición registrados.</p>}
      {groups.filter((g) => g.rows.length).map((g) => (
        <section key={g.key} className="space-y-2">
          <h2 className={cn("text-sm font-bold", g.tone)}>{g.title} · {g.rows.length}</h2>
          <ul className="rounded-xl border border-gray-200 bg-white divide-y divide-gray-100">
            {g.rows.map((r) => (
              <li key={r.planId} className="flex items-center gap-3 px-3 py-2.5">
                <Link href={`${basePath}/clients/${r.clientId}?tab=${basePath === "/coaching" ? "membership" : "ep"}`} className="flex-1 min-w-0">
                  <p className="font-semibold text-sm text-gray-900 truncate">{r.name}{r.standby && <span className="ml-1.5 text-[10px] font-normal text-gray-400">stand-by</span>}</p>
                  <p className="text-xs text-gray-500 truncate"><span className={trainerStyle(r.trainer).text}>{r.trainer}</span> · Nutrición {nutritionLabel(r.type).toLowerCase()}{r.start ? ` · desde ${formatYmdLong(r.start)}` : ""}</p>
                  <p className={cn("text-xs font-medium", g.tone)}>{formatYmdLong(r.end)} · {when(r.daysLeft)}</p>
                  {(() => {
                    const c = checks.get(r.clientId)?.[0]
                    if (!c) return <p className="text-[11px] text-gray-400">Sin controles de nutrición</p>
                    const what = [...c.findings.map(findingLabel), c.comment].filter(Boolean).join(" · ")
                    return (
                      <p className={cn("text-[11px] truncate", c.needsReview ? "font-medium text-amber-700" : "text-gray-500")}>
                        🩺 Control {formatYmdLong(c.date)}{what ? ` · ${what}` : ""}{c.trainingAction !== "MANTENER" ? ` · ${c.needsReview ? "⚠️ " : "✅ "}${actionShort(c.trainingAction)}` : ""}
                      </p>
                    )
                  })()}
                </Link>
                <ChevronRight className="h-4 w-4 shrink-0 text-gray-300" />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
