"use client"

import { cn } from "@/lib/utils"

// Lo primero que ve el directorio: cómo está el negocio en una frase, cuatro indicadores y las decisiones por tomar.

const S = (n: number) => `${Math.round(n) < 0 ? "−" : ""}S/\u00a0${Math.abs(Math.round(n)).toLocaleString("en-US")}`

export type Signal = { label: string; value: string; hint: string; level: "bad" | "warn" | "ok" }
export type Decision = { title: string; amount: string; why: string; ask: string; href: string }
const LEVEL = { bad: ["●", "Crítico", "text-red-700"], warn: ["▲", "Atención", "text-amber-800"], ok: ["✓", "Bien", "text-emerald-700"] } as const

export default function BoardSummary({ monthlyGap, debtNow, debtEnd, endMonth, signals, decisions }: { monthlyGap: number; debtNow: number; debtEnd: number; endMonth: string; signals: Signal[]; decisions: Decision[] }) {
  return (
    <>
      <section className="rounded-xl bg-[#0f1f3d] p-4 text-white md:p-6">
        <p className="text-sm text-white/80">Situación</p>
        <p className="mt-1 text-xl font-bold leading-snug md:text-2xl">
          {monthlyGap > 0 ? <>Cada mes faltan unos {S(monthlyGap)} para cubrir los pagos.</> : <>Lo que entra cubre los pagos del mes y la deuda va bajando.</>}
        </p>
        <p className="mt-2 text-[15px] leading-relaxed text-white/90">Si todo sigue igual, la deuda pasaría de {S(debtNow)} a <b>{S(debtEnd)}</b> en {endMonth}. Abajo están las decisiones que la cambian.</p>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {signals.map((s) => {
          const [icon, word, color] = LEVEL[s.level]
          return (
            <div key={s.label} className="rounded-xl border border-gray-200 bg-white p-3 md:p-4">
              <p className="text-sm text-gray-600">{s.label}</p>
              <p className="mt-1 whitespace-nowrap text-xl font-bold text-gray-900 md:text-3xl">{s.value}</p>
              <p className={cn("text-sm font-semibold", color)}><span aria-hidden>{icon}</span> {word}</p>
              <p className="mt-1 text-xs text-gray-600 md:text-sm">{s.hint}</p>
            </div>
          )
        })}
      </div>

      <section className="rounded-xl border-2 border-[#0f1f3d] bg-white p-4 md:p-5">
        <h2 className="text-lg font-bold text-gray-900">Decisiones para el directorio</h2>
        <p className="mt-0.5 text-sm text-gray-600">En orden de urgencia. Los montos se calculan solos con los datos de hoy.</p>
        <ol className="mt-2 divide-y divide-gray-200">
          {decisions.map((d, i) => (
            <li key={d.title} className="grid gap-1 py-3 md:grid-cols-[minmax(0,1fr)_auto] md:gap-x-6">
              <p className="font-semibold text-gray-900">{i + 1}. {d.title}</p>
              <p className="font-bold tabular-nums text-gray-900 md:text-right">{d.amount}</p>
              <div className="text-[15px] text-gray-700 md:col-span-2">
                <p>{d.why}</p>
                <p className="mt-1 text-gray-900"><b>Hay que decidir:</b> {d.ask} <a href={d.href} className="whitespace-nowrap underline">Ver detalle</a></p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}
