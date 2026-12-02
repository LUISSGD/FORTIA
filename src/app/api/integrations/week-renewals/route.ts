import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { addCalendarDays, calendarDate, calendarYmd } from "@/lib/calendar"
import { diffDaysYmd, todayYmd } from "@/lib/coaching/dates"
import { RENEWAL_SELECT, renewalPrice } from "@/lib/finance/renewals"
import { getPtPanel } from "@/lib/coaching/pt-panel"
import { botGuard } from "@/lib/integrations/bot"

export const dynamic = "force-dynamic"

type Row = { name: string; plan: string; trainer: string | null; date: string | null; daysLeft: number | null; classesLeft: number | null; amount: number | null; source: "membership" | "pt" }

/**
 * GET /api/integrations/week-renewals?days=7 — quién tiene que renovar en los próximos días (y quién venció hace ≤7),
 * para que Luis lo pida por WhatsApp al bot ("renovaciones"). Membresías por fecha de vencimiento (solo activos,
 * sin los que van por clases); personalizados por clases (por renovar o terminaron hace ≤7 días).
 * Separado en "elite" (plan Elite Athlete) y "membresia" (el resto). Incluye a quienes no tienen celular.
 */
export async function GET(req: Request) {
  const denied = botGuard(req)
  if (denied) return denied
  const days = Math.max(1, Math.min(31, Math.trunc(Number(new URL(req.url).searchParams.get("days") ?? 7)) || 7))
  const today = todayYmd()

  const clients = await prisma.client.findMany({
    where: {
      isActive: true,
      partnerOfId: null,
      membershipEnd: { gte: calendarDate(addCalendarDays(today, -7)), lte: calendarDate(addCalendarDays(today, days)) },
    },
    select: { id: true, firstName: true, lastName: true, trainer: true, membershipEnd: true, ...RENEWAL_SELECT },
  })
  const rows: Row[] = []
  for (const c of clients) {
    const { price, planName, isTraining } = renewalPrice(c)
    if (isTraining) continue // va por clases: sale abajo, en personalizados
    const date = calendarYmd(c.membershipEnd!)
    rows.push({ name: `${c.firstName} ${c.lastName}`.replace(/\s+/g, " ").trim(), plan: planName, trainer: c.trainer, date, daysLeft: diffDaysYmd(date, today), classesLeft: null, amount: price || null, source: "membership" })
  }

  const pt = await getPtPanel({ withMoney: true })
  for (const r of pt.rows) {
    const recentEnd = r.state === "ended" && (r.daysToLast ?? -999) >= -7
    if (r.state !== "renew" && !recentEnd) continue
    rows.push({ name: r.name, plan: r.plan, trainer: r.trainer || null, date: r.last, daysLeft: r.daysToLast, classesLeft: r.remaining, amount: r.price, source: "pt" })
  }

  const isElite = (p: string) => /elite/i.test(p.normalize("NFD").replace(/[̀-ͯ]/g, ""))
  const byDate = (a: Row, b: Row) => (a.daysLeft ?? 999) - (b.daysLeft ?? 999)
  return NextResponse.json({
    today,
    days,
    membresia: rows.filter((r) => !isElite(r.plan)).sort(byDate),
    elite: rows.filter((r) => isElite(r.plan)).sort(byDate),
  })
}
