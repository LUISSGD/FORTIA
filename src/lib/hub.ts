// Pantalla de inicio del celular ("Inicio"): todos los módulos como tarjetas, agrupados por lo que la persona quiere hacer
// (no por cómo está armado el sistema). Reglas puras, sin base de datos: las usan las páginas /inicio y /trainer/inicio.
// Pantalla nueva en el menú del administrador o del entrenador: agregarla aquí. Para el staff (rol USER) cada tarjeta
// va atada a un módulo de `staff-access.ts`: si el admin no se lo dio, no aparece.

import { staffHome, type StaffModule } from "@/lib/staff-access"

export type BadgeKey = "agenda" | "vencen" | "cobranza" | "interesados" | "riesgo"
export type HubRole = "ADMIN" | "USER" | "TRAINER"

export type HubItem = {
  key: string
  emoji: string
  title: string
  hint: string
  href: string
  badge?: BadgeKey
  /** El contador pide atención (rojo) en vez de informar (verde) */
  alert?: boolean
}
/** collapsed: empieza plegada (lo que se usa menos); un toque en su título la abre */
export type HubSection = { id: string; title: string; items: HubItem[]; collapsed?: boolean }

type Def = {
  section: string
  key: string
  emoji: string
  title: string
  hint: string
  badge?: BadgeKey
  alert?: boolean
  /** Dónde se abre para el administrador */
  admin?: string
  /** Módulo y ruta del staff (rol USER). Sin esto, la tarjeta es solo del administrador */
  staff?: { module: StaffModule; href: string }
}

const SECTIONS: { id: string; title: string }[] = [
  { id: "dia", title: "Cada día" },
  { id: "alumnos", title: "Alumnos" },
  { id: "dinero", title: "Dinero" },
  { id: "biblioteca", title: "Biblioteca" },
  { id: "equipo", title: "Equipo y ajustes" },
]

const DEFS: Def[] = [
  // ── Cada día
  { section: "dia", key: "hoy", emoji: "☀️", title: "Hoy", hint: "Lo importante del día en una pantalla", admin: "/coaching/hoy", staff: { module: "today", href: "/hoy" } },
  { section: "dia", key: "agenda", emoji: "📅", title: "Agenda", hint: "Clases personalizadas y pruebas: marca asistencia", admin: "/coaching/agenda", badge: "agenda" },
  { section: "dia", key: "asistencia", emoji: "🙋", title: "Asistencia", hint: "Quién vino, quién dejó de venir y a quién escribir", admin: "/coaching/asistencia", badge: "riesgo", alert: true },
  { section: "dia", key: "cobranza", emoji: "💰", title: "Cobranza de hoy", hint: "A quién escribir por renovación o saldo", admin: "/finances/cobranza", badge: "cobranza", alert: true },
  { section: "dia", key: "interesados", emoji: "🎯", title: "Interesados", hint: "Prospectos nuevos y clases de prueba", admin: "/coaching/interesados", badge: "interesados" },

  // ── Alumnos
  { section: "alumnos", key: "clientes", emoji: "👥", title: "Clientes", hint: "Fichas, planes y pagos", admin: "/coaching/clients", staff: { module: "clients", href: "/clients" } },
  { section: "alumnos", key: "vencen", emoji: "⏳", title: "Por vencer", hint: "Membresías, rutinas y nutrición que terminan", admin: "/coaching/vencimientos", badge: "vencen" },
  { section: "alumnos", key: "personal", emoji: "🏋️", title: "Entrena. Personal", hint: "Paquetes de clases y renovaciones", admin: "/training-plans", staff: { module: "training", href: "/training-plans" } },
  { section: "alumnos", key: "nutricion-gym", emoji: "🥗", title: "Nutrición gym", hint: "Pacientes, consultas y agenda", admin: "/nutrition", staff: { module: "nutrition", href: "/nutrition" } },
  { section: "alumnos", key: "comunidad", emoji: "🏆", title: "Comunidad", hint: "Retos y ranking de alumnos", admin: "/coaching/community" },

  // ── Dinero
  { section: "dinero", key: "kpis", emoji: "🚦", title: "KPIs", hint: "Los números clave con su meta y semáforo", admin: "/finances/kpis" },
  { section: "dinero", key: "panel", emoji: "🧭", title: "Panel del negocio", hint: "Deuda, escenarios, quién entró y quién se fue", admin: "/finances/panel" },
  { section: "dinero", key: "finanzas", emoji: "💵", title: "Finanzas", hint: "Ingresos, egresos y resumen del mes", admin: "/finances", staff: { module: "finances", href: "/finances" } },
  { section: "dinero", key: "ventas", emoji: "🚀", title: "Objetivos de ventas", hint: "Cuánto vender este mes y cómo vamos", admin: "/ventas", staff: { module: "sales", href: "/ventas" } },
  { section: "dinero", key: "renovaciones", emoji: "🔄", title: "Renovaciones", hint: "Quién renueva y cuánto tarda", admin: "/finances/renovaciones", staff: { module: "projection", href: "/finances/renovaciones" } },
  { section: "dinero", key: "movimientos", emoji: "🧾", title: "Ingresos y egresos", hint: "Historial completo de movimientos", staff: { module: "movements", href: "/finances/income" } },
  { section: "dinero", key: "plan", emoji: "🗓️", title: "Plan del mes", hint: "Caja, prioridades de pago y ventas", admin: "/finances/plan", staff: { module: "plan", href: "/finances/plan" } },
  { section: "dinero", key: "gastos", emoji: "📉", title: "Gastos", hint: "Gastos mensuales del negocio", admin: "/finances/monthly-expenses", staff: { module: "expenses", href: "/finances/monthly-expenses" } },
  { section: "dinero", key: "obligaciones", emoji: "📌", title: "Obligaciones", hint: "Cuadro anual de pagos", admin: "/finances/obligaciones", staff: { module: "obligations", href: "/finances/obligaciones" } },
  { section: "dinero", key: "deudas", emoji: "🏦", title: "Deudas", hint: "Préstamos y deudas del negocio", admin: "/debts", staff: { module: "debts", href: "/debts" } },
  { section: "dinero", key: "membresias", emoji: "🎫", title: "Membresías", hint: "Planes y precios", admin: "/memberships", staff: { module: "memberships", href: "/memberships" } },
  { section: "dinero", key: "reportes", emoji: "📊", title: "Reportes", hint: "Totales por mes y Excel", admin: "/finances/reports", staff: { module: "reports", href: "/finances/reports" } },
  { section: "dinero", key: "dashboard", emoji: "📈", title: "Dashboard", hint: "Resumen general con los totales", admin: "/dashboard", staff: { module: "dashboard", href: "/dashboard" } },

  // ── Biblioteca
  { section: "biblioteca", key: "rutinas", emoji: "📋", title: "Rutinas", hint: "Programas de entrenamiento", admin: "/coaching/programs" },
  { section: "biblioteca", key: "ejercicios", emoji: "🎥", title: "Ejercicios", hint: "Biblioteca con videos", admin: "/coaching/exercises" },
  { section: "biblioteca", key: "planes-nutricion", emoji: "🍽️", title: "Planes de nutrición", hint: "Planes y alimentos", admin: "/coaching/nutrition" },
  { section: "biblioteca", key: "documentos", emoji: "📄", title: "Documentos", hint: "Archivos para los alumnos", admin: "/coaching/documents" },

  // ── Equipo y ajustes
  { section: "equipo", key: "clases-entrenador", emoji: "🧑‍🏫", title: "Clases por entrenador", hint: "Clases dadas del mes y comisiones", admin: "/coaching/agenda/clases" },
  { section: "equipo", key: "mensajes", emoji: "💬", title: "Mensajes", hint: "Avisos a los alumnos", admin: "/coaching/messages" },
  { section: "equipo", key: "automatizaciones", emoji: "⚙️", title: "Automatizaciones", hint: "Avisos y tareas automáticas", admin: "/coaching/automations" },
  { section: "equipo", key: "importar", emoji: "📥", title: "Importar", hint: "Cargar clientes desde Excel", admin: "/coaching/import" },
  { section: "equipo", key: "usuarios", emoji: "🔐", title: "Usuarios y accesos", hint: "Quién entra y qué puede ver", admin: "/settings/users" },
]

/** El entrenador tiene su propio panel (/trainer): sus pantallas, agrupadas igual. */
const TRAINER_DEFS: (Omit<Def, "admin" | "staff"> & { href: string })[] = [
  { section: "dia", key: "hoy", emoji: "☀️", title: "Hoy", hint: "Tus clases de hoy y lo pendiente", href: "/trainer/hoy" },
  { section: "dia", key: "agenda", emoji: "📅", title: "Agenda", hint: "Tus clases y pruebas: marca asistencia", href: "/trainer/agenda" },
  { section: "dia", key: "asistencia", emoji: "🙋", title: "Asistencia", hint: "Marca a los alumnos que viste hoy", href: "/trainer/asistencia" },
  { section: "alumnos", key: "clientes", emoji: "👥", title: "Mis alumnos", hint: "Rutinas, check-ins y chat", href: "/trainer/clients" },
  { section: "alumnos", key: "vencen", emoji: "⏳", title: "Por vencer", hint: "Rutinas y membresías que terminan", href: "/trainer/vencimientos" },
  { section: "alumnos", key: "clases", emoji: "✅", title: "Clases del mes", hint: "Dadas, por dar y faltas", href: "/trainer/clases" },
  { section: "biblioteca", key: "rutinas", emoji: "📋", title: "Rutinas", hint: "Programas de entrenamiento", href: "/trainer/programs" },
  { section: "biblioteca", key: "ejercicios", emoji: "🎥", title: "Ejercicios", hint: "Biblioteca con videos", href: "/trainer/exercises" },
]

// Lo que se usa menos empieza plegado para que el Inicio no sea larguísimo
const COLLAPSED = new Set(["biblioteca", "equipo"])

function group(items: (HubItem & { section: string })[], collapse = true): HubSection[] {
  return SECTIONS.map((s) => ({
    id: s.id,
    title: s.title,
    items: items.filter((i) => i.section === s.id).map((i) => ({ key: i.key, emoji: i.emoji, title: i.title, hint: i.hint, href: i.href, ...(i.badge ? { badge: i.badge } : {}), ...(i.alert ? { alert: true } : {}) })),
    ...(collapse && COLLAPSED.has(s.id) ? { collapsed: true } : {}),
  })).filter((s) => s.items.length)
}

/**
 * Tarjetas que le tocan a cada rol.
 * - ADMIN: todo.
 * - USER (staff): solo lo que su administrador le activó (`modules`).
 * - TRAINER: las pantallas de su panel.
 */
export function hubSections(role: HubRole, modules: readonly string[] = []): HubSection[] {
  if (role === "TRAINER") return group(TRAINER_DEFS, false)
  if (role === "USER") {
    return group(
      DEFS.filter((d) => d.staff && modules.includes(d.staff.module)).map((d) => ({
        section: d.section, key: d.key, emoji: d.emoji, title: d.title, hint: d.hint, href: d.staff!.href, ...(d.badge ? { badge: d.badge } : {}),
      })),
    )
  }
  return group(
    DEFS.filter((d) => d.admin).map((d) => ({
      section: d.section, key: d.key, emoji: d.emoji, title: d.title, hint: d.hint, href: d.admin!, ...(d.badge ? { badge: d.badge } : {}), ...(d.alert ? { alert: true } : {}),
    })),
  )
}

/** Contadores que puede ver cada rol: solo los de tarjetas que tiene. */
export function badgeKeysFor(role: HubRole, modules: readonly string[] = []): BadgeKey[] {
  const keys = new Set<BadgeKey>()
  for (const s of hubSections(role, modules)) for (const i of s.items) if (i.badge) keys.add(i.badge)
  return [...keys]
}

/** A dónde manda la pantalla de inicio de la app instalada en el celular. */
export function mobileHome(role: string | undefined, modules: readonly string[] = []): string | null {
  if (role === "ADMIN") return "/inicio"
  if (role === "USER") return staffHome(modules) === "/sin-acceso" ? null : "/inicio"
  return null
}

/** El celular se reconoce por el navegador (iPhone, Android o similar); la computadora sigue con su pantalla de siempre. */
export const isMobileAgent = (ua: string | null | undefined) => /iphone|ipod|android.+mobile|windows phone|mobile/i.test(ua ?? "")
