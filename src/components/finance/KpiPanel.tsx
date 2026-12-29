import Link from "next/link"
import { Check, Minus, TrendingUp, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { monthName, type Kpi, type KpiGroup, type KpiState } from "@/lib/finance/kpis"

// Panel de KPIs: un vistazo por área. El detalle de cada indicador está en la pantalla a la que lleva su tarjeta.

const STATE: Record<KpiState, { label: string; cls: string; icon: typeof Check }> = {
  ok: { label: "En meta", cls: "bg-emerald-50 text-emerald-800", icon: Check },
  near: { label: "En camino", cls: "bg-amber-50 text-amber-900", icon: TrendingUp },
  low: { label: "Por debajo", cls: "bg-red-50 text-red-800", icon: X },
  none: { label: "Sin datos", cls: "bg-gray-100 text-gray-700", icon: Minus },
}

function show(k: Kpi, v: number) {
  const n = `${v < 0 ? "−" : k.signed && v > 0 ? "+" : ""}`, abs = Math.abs(Math.round(v)).toLocaleString("en-US")
  return k.unit === "soles" ? `${n}S/ ${abs}` : k.unit === "pct" ? `${n}${abs} %` : k.unit === "days" ? `${n}${abs} ${Math.round(v) === 1 ? "día" : "días"}` : `${n}${abs}`
}

function Trend({ k, month }: { k: Kpi; month: string }) {
  const t = k.trend!
  const up = Math.max(0, ...t.map((x) => x.value)), down = Math.max(0, ...t.map((x) => -x.value)), range = Math.max(1, up + down)
  const H = 32
  // En las barras el dinero va en miles
  const tag = (v: number) => (k.unit === "soles" ? (v / 1000).toFixed(1) : `${v < 0 ? "−" : k.signed && v > 0 ? "+" : ""}${Math.abs(v)}`)
  return (
    <figure className="mt-3">
      <ol className="flex gap-2">
        {t.map((x) => (
          <li key={x.month} title={`${monthName(x.month)}: ${show(k, x.value)}`} className="min-w-0 flex-1 text-center text-xs text-gray-600">
            <span className={cn("block tabular-nums", x.month === month && "font-semibold text-gray-900")}>{tag(x.value)}</span>
            <span aria-hidden className="relative mx-auto block w-full max-w-6" style={{ height: H }}>
              <span className={cn("absolute inset-x-0", x.value < 0 ? "rounded-b" : "rounded-t", x.month === month ? "bg-[#0f1f3d]" : "bg-slate-300")}
                style={{ height: Math.max(2, (Math.abs(x.value) / range) * H), ...(x.value < 0 ? { top: (up / range) * H } : { bottom: (down / range) * H }) }} />
            </span>
            <span className="block">{monthName(x.month).slice(0, 3)}</span>
          </li>
        ))}
      </ol>
      <figcaption className="mt-1 text-xs text-gray-600">{k.unit === "soles" ? "Miles de soles por mes" : k.unit === "pct" ? "Porcentaje por mes" : "Por mes"}{t.at(-1)?.month === month && `; ${monthName(month)} va hasta hoy`}</figcaption>
    </figure>
  )
}

export default function KpiPanel({ groups, today }: { groups: KpiGroup[]; today: string }) {
  const all = groups.flatMap((g) => g.items), count = (s: KpiState) => all.filter((k) => k.state === s).length
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header>
        <h1 className="text-xl font-bold text-gray-900">KPIs</h1>
        <p className="text-sm text-gray-600">Al {today.slice(8)}/{today.slice(5, 7)}/{today.slice(0, 4)}. Toca un indicador para ver su detalle.</p>
        <ul className="mt-3 flex flex-wrap gap-2 text-sm">
          {(["ok", "near", "low", "none"] as const).filter((s) => count(s)).map((s) => {
            const I = STATE[s].icon
            return <li key={s} className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium", STATE[s].cls)}><I aria-hidden className="size-4" />{count(s)} {STATE[s].label.toLowerCase()}</li>
          })}
        </ul>
      </header>
      {groups.map((g) => (
        <section key={g.title} aria-label={g.title}>
          <h2 className="font-bold text-gray-900">{g.title}</h2>
          <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {g.items.map((k) => {
              const s = STATE[k.state], I = s.icon
              return (
                <Link key={k.key} href={k.href} className="block rounded-xl border border-gray-200 bg-white p-4 hover:border-gray-400">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-medium text-gray-700">{k.title}</h3>
                    <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold", s.cls)}><I aria-hidden className="size-3" />{s.label}</span>
                  </div>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-gray-900">{k.value === null ? "–" : show(k, k.value)}</p>
                  <p className="text-sm text-gray-800">Meta: {k.goal}</p>
                  <p className="mt-1 text-xs text-gray-600">{k.hint}</p>
                  {k.trend && k.trend.length > 1 && <Trend k={k} month={today.slice(0, 7)} />}
                </Link>
              )
            })}
          </div>
        </section>
      ))}
      <details className="rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-700">
        <summary className="cursor-pointer font-semibold">Cómo leer los colores</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li><b>En meta:</b> ya llegó.</li>
          <li><b>En camino:</b> todavía no llega. En los totales del mes, lleva lo que corresponde a la fecha; en los porcentajes y niveles, está al 85 % de la meta o más.</li>
          <li><b>Por debajo:</b> va atrasado o está lejos de la meta.</li>
          <li>Las metas de renovación y de inscripción se cambian en Objetivos de ventas.</li>
        </ul>
      </details>
    </div>
  )
}
