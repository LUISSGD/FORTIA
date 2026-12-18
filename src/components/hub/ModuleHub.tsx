"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { ChevronDown, RefreshCw } from "lucide-react"
import { cn } from "@/lib/utils"
import PushToggle from "@/components/coaching/PushToggle"
import type { BadgeKey, HubSection } from "@/lib/hub"

const fecha = () => new Intl.DateTimeFormat("es-PE", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Lima" }).format(new Date())
const hora = (d: Date) => new Intl.DateTimeFormat("es-PE", { hour: "numeric", minute: "2-digit", timeZone: "America/Lima" }).format(d)

/**
 * "Inicio" del celular: cada módulo es una tarjeta grande y agrupada por lo que se quiere hacer. Los contadores (clases de hoy, a quién
 * cobrar, por vencer…) se piden aparte para que la pantalla abra al instante, y se actualizan al volver a la app o con el botón ↻.
 */
export default function ModuleHub({ name, sections, canPush }: { name: string; sections: HubSection[]; canPush: boolean }) {
  // Grupos abiertos o plegados: empieza como indica el catálogo y se recuerda lo que cada persona prefiera en este celular
  const [open, setOpen] = useState<Record<string, boolean>>(() => Object.fromEntries(sections.map((s) => [s.id, !s.collapsed])))
  const [badges, setBadges] = useState<Partial<Record<BadgeKey, number>>>({})
  const [loading, setLoading] = useState(false)
  const [at, setAt] = useState<Date | null>(null)
  const wantsBadges = sections.some((s) => s.items.some((i) => i.badge))

  const load = useCallback(async () => {
    if (!wantsBadges) return
    setLoading(true)
    try {
      const res = await fetch("/api/hub/badges", { cache: "no-store" })
      if (res.ok) {
        setBadges((await res.json()).badges ?? {})
        setAt(new Date())
      }
    } catch {
      /* sin señal: se quedan los números anteriores */
    } finally {
      setLoading(false)
    }
  }, [wantsBadges])

  useEffect(() => {
    try {
      const saved: Record<string, unknown> = JSON.parse(localStorage.getItem("hub-open") || "{}")
      if (saved && typeof saved === "object") {
        setOpen((o) => {
          const next = { ...o }
          for (const [k, v] of Object.entries(saved)) if (k in o && typeof v === "boolean") next[k] = v
          return next
        })
      }
    } catch {
      /* sin almacenamiento: se usa lo de siempre */
    }
  }, [])

  const toggle = (id: string) =>
    setOpen((o) => {
      const next = { ...o, [id]: !o[id] }
      try { localStorage.setItem("hub-open", JSON.stringify(next)) } catch { /* ignorar */ }
      return next
    })

  useEffect(() => {
    load()
    const onVisible = () => document.visibilityState === "visible" && load()
    document.addEventListener("visibilitychange", onVisible)
    return () => document.removeEventListener("visibilitychange", onVisible)
  }, [load])

  const first = name.trim().split(/\s+/)[0] || "equipo"

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-8 pt-5 md:max-w-5xl md:px-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold tracking-tight text-gray-900">Hola, {first}</h1>
          <p className="mt-0.5 text-sm text-gray-500 first-letter:uppercase">{fecha()}</p>
        </div>
        {wantsBadges && (
          <button
            type="button"
            onClick={load}
            disabled={loading}
            aria-label="Actualizar contadores"
            className="flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3 text-xs font-medium text-gray-500 shadow-sm active:bg-gray-50"
          >
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
            {at ? hora(at) : "Actualizar"}
          </button>
        )}
      </div>

      {canPush && <div className="mt-4"><PushToggle variant="banner" /></div>}

      {sections.map((section) => (
        <section key={section.id} className="mt-6">
          <h2>
            <button
              type="button"
              onClick={() => toggle(section.id)}
              aria-expanded={open[section.id] !== false}
              className="mb-2.5 flex w-full items-center justify-between rounded-lg px-1 py-1 text-xs font-semibold uppercase tracking-wider text-gray-400 active:bg-gray-50"
            >
              <span>{section.title} <span className="font-medium normal-case tracking-normal text-gray-300">· {section.items.length}</span></span>
              <ChevronDown className={cn("h-4 w-4 transition-transform", open[section.id] === false && "-rotate-90")} />
            </button>
          </h2>
          <div className={cn("grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4", open[section.id] === false && "hidden")}>
            {section.items.map((item) => {
              const count = item.badge ? badges[item.badge] : undefined
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  className="relative flex min-h-[132px] flex-col rounded-2xl border border-gray-200 bg-white p-4 shadow-sm transition active:scale-[0.98] active:bg-gray-50"
                >
                  {count !== undefined && count > 0 && (
                    <span
                      aria-label={`${count} pendientes`}
                      className={cn(
                        "absolute right-3 top-3 flex h-7 min-w-7 items-center justify-center rounded-full px-2 text-sm font-bold text-white",
                        item.alert ? "bg-orange-500" : "bg-emerald-500",
                      )}
                    >
                      {count > 99 ? "99+" : count}
                    </span>
                  )}
                  <span className="text-[34px] leading-none" aria-hidden>{item.emoji}</span>
                  <span className="mt-3 text-[17px] font-bold leading-snug text-gray-900">{item.title}</span>
                  <span className="mt-1 text-[13px] leading-snug text-gray-500">{item.hint}</span>
                </Link>
              )
            })}
          </div>
        </section>
      ))}

      {sections.length === 0 && (
        <p className="mt-10 rounded-2xl border border-dashed border-gray-200 p-6 text-center text-sm text-gray-500">
          Todavía no tienes pantallas asignadas. Pídele a Luis que te dé acceso.
        </p>
      )}
    </div>
  )
}
