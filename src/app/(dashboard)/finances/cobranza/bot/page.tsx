import Link from "next/link"
import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { fetchBotPreview, type BotPreviewItem } from "@/lib/integrations/bot-preview"
import { botAudit, type AuditRow } from "@/lib/integrations/bot-audit"

// Avisos del bot de WhatsApp: a quién le escribiría en su próxima corrida y con qué mensaje.
// Solo consulta: no envía nada. La lista la calcula el bot con las mismas reglas que usa para enviar.

const STEP_TONE: Record<string, string> = {
  PRE: "bg-amber-50 text-amber-700 border-amber-200",
  DUE: "bg-red-50 text-red-700 border-red-200",
  LATE: "bg-red-50 text-red-700 border-red-200",
  REACTIVATE: "bg-sky-50 text-sky-700 border-sky-200",
}

function when(i: BotPreviewItem) {
  const d = i.daysLeft
  if (d === null || d === undefined) return ""
  if (d === 0) return "vence hoy"
  if (d === 1) return "vence mañana"
  if (d > 0) return `vence en ${d} días`
  return d === -1 ? "venció ayer" : `venció hace ${-d} días`
}

function hour(cron: string) {
  const [m, h] = cron.split(" ")
  const hh = Number(h)
  if (Number.isNaN(hh)) return cron
  return `${hh % 12 || 12}:${String(Number(m) || 0).padStart(2, "0")} ${hh < 12 ? "a. m." : "p. m."}`
}

export default async function BotAvisosPage() {
  const session = await auth()
  if (session?.user?.role !== "ADMIN") redirect("/login")
  const [{ data, error }, audit] = await Promise.all([fetchBotPreview(), botAudit().catch(() => null)])
  const noPhone = audit?.rows.filter((r) => r.detail.startsWith("Sin celular")).length ?? 0
  const toSend = data?.items.filter((i) => i.send) ?? []
  const skipped = data?.items.filter((i) => !i.send) ?? []

  return (
    <div className="max-w-2xl mx-auto space-y-4 pb-24">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Avisos del bot</h1>
          <p className="text-sm text-gray-500">A quién le escribiría el bot de WhatsApp en su próxima corrida y con qué mensaje. Esta pantalla no envía nada.</p>
        </div>
        <Link href="/finances/cobranza" className="shrink-0 rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:border-gray-400">← Cobranza</Link>
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      {noPhone > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          <b>{noPhone} {noPhone === 1 ? "alumno" : "alumnos"} con vencimiento cerca no {noPhone === 1 ? "tiene" : "tienen"} celular en su ficha</b>: el bot no les puede escribir.
          Agrégalos en Cobranza (casilla &quot;Agregar celular&quot;) o en la ficha de cada uno. Ver la revisión por persona abajo.
        </div>
      )}

      {data && (
        <>
          <div className={`rounded-xl border p-3 text-sm ${data.enabled ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}>
            {data.enabled
              ? <>Los avisos están <b>encendidos</b>: salen todos los días a las {hour(data.schedule)}.</>
              : <>Los avisos están <b>en pausa</b>: esta es la lista que saldría si se encendieran hoy.</>}
            {data.skipPlans.length > 0 && <> No reciben avisos automáticos: <b>{data.skipPlans.join(", ")}</b>.</>}
          </div>

          <section className="space-y-2">
            <h2 className="text-sm font-bold text-gray-900">Recibirían un mensaje <span className="font-normal text-gray-500">({toSend.length})</span></h2>
            {toSend.length === 0 && <p className="text-sm text-gray-500">Nadie por ahora.</p>}
            {toSend.map((i) => (
              <details key={`${i.clientId}-${i.step}`} className="rounded-xl border border-gray-200 bg-white p-3">
                <summary className="cursor-pointer list-none">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link href={`/coaching/clients/${i.clientId}?tab=membership`} className="font-semibold text-gray-900 hover:text-orange-600">{i.name}</Link>
                      <p className="text-xs text-gray-500">{[i.plan, when(i)].filter(Boolean).join(" · ")}</p>
                    </div>
                    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium ${STEP_TONE[i.step] ?? "bg-gray-50 text-gray-700 border-gray-200"}`}>{i.stepLabel}</span>
                  </div>
                  <p className="mt-1 text-xs text-gray-500">
                    {i.withLink ? `Con link de pago Culqi (S/ ${Number(i.amount).toFixed(2)})` : "Sin link de pago"} · {i.channel === "plantilla" ? `plantilla ${i.template}` : "mensaje normal (escribió en las últimas 24 h)"} · <span className="underline">ver mensaje</span>
                  </p>
                </summary>
                <p className="mt-2 whitespace-pre-line rounded-lg bg-emerald-50 p-2.5 text-sm text-gray-800">{i.message}</p>
              </details>
            ))}
          </section>

          {skipped.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-sm font-bold text-gray-900">No recibirían mensaje <span className="font-normal text-gray-500">({skipped.length})</span></h2>
              <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
                {skipped.map((i) => (
                  <li key={`${i.clientId}-${i.step}`} className="flex items-start justify-between gap-2 p-3 text-sm">
                    <div className="min-w-0">
                      <Link href={`/coaching/clients/${i.clientId}?tab=membership`} className="font-medium text-gray-900 hover:text-orange-600">{i.name}</Link>
                      <p className="text-xs text-gray-500">{[i.plan, i.stepLabel, when(i)].filter(Boolean).join(" · ")}</p>
                    </div>
                    <span className="shrink-0 text-right text-xs text-gray-500">{i.reason}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {audit && <AuditSection rows={audit.rows} />}

          <p className="text-[11px] text-gray-400">Calculado por el bot el {new Date(data.generatedAt).toLocaleString("es-PE", { timeZone: "America/Lima", dateStyle: "medium", timeStyle: "short" })}. Si corriges una fecha en la app, recarga esta página para ver el cambio.</p>
        </>
      )}
    </div>
  )
}

const AUDIT_GROUPS: { key: AuditRow["status"]; title: string; tone: string }[] = [
  { key: "today", title: "Le toca aviso hoy", tone: "text-emerald-700" },
  { key: "later", title: "Le tocará más adelante", tone: "text-amber-700" },
  { key: "never", title: "No recibirá aviso automático", tone: "text-gray-700" },
]

function dueText(r: AuditRow) {
  const d = r.daysLeft
  const when = d === 0 ? "vence hoy" : d === 1 ? "vence mañana" : d > 0 ? `vence en ${d} días` : d === -1 ? "venció ayer" : `venció hace ${-d} días`
  return `${r.dueDate.slice(8, 10)}/${r.dueDate.slice(5, 7)} · ${when}`
}

function AuditSection({ rows }: { rows: AuditRow[] }) {
  if (!rows.length) return null
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-bold text-gray-900">Revisión por persona <span className="font-normal text-gray-500">(venció hace 60 días o menos, o vence en los próximos 5)</span></h2>
      {AUDIT_GROUPS.map((g) => {
        const list = rows.filter((r) => r.status === g.key)
        if (!list.length) return null
        return (
          <div key={g.key} className="space-y-1">
            <p className={`text-xs font-semibold ${g.tone}`}>{g.title} · {list.length}</p>
            <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
              {list.map((r) => (
                <li key={r.clientId} className="p-3 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <Link href={`/coaching/clients/${r.clientId}?tab=membership`} className="font-medium text-gray-900 hover:text-orange-600">{r.name}</Link>
                    <span className="shrink-0 text-xs text-gray-500">{dueText(r)}</span>
                  </div>
                  <p className="text-xs text-gray-500">{r.plan}</p>
                  <p className="mt-0.5 text-xs text-gray-700">{r.detail}</p>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </section>
  )
}

