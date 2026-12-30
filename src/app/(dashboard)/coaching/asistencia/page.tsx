import Link from "next/link"
import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { cn } from "@/lib/utils"
import { getAttendanceBoard, getMarkList, markableDay } from "@/lib/coaching/attendance"
import { todayYmd } from "@/lib/coaching/dates"
import { withCoachErrors } from "@/components/coaching/withCoachErrors"
import MarkAttendance from "@/components/coaching/attendance/MarkAttendance"
import RiskBoard from "@/components/coaching/attendance/RiskBoard"

export const dynamic = "force-dynamic"

async function AttendancePage({ searchParams }: PageProps<"/coaching/asistencia">) {
  const session = await auth()
  if (session?.user?.role !== "ADMIN") redirect("/login")
  const sp = await searchParams
  const marking = sp.ver === "marcar"
  const data = marking ? await getMarkList(markableDay(sp.dia) ?? todayYmd()) : null
  return (
    <div className="mx-auto max-w-5xl space-y-4 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-gray-900">Asistencia</h1>
        <nav className="flex rounded-lg bg-gray-100 p-1 text-sm font-medium">
          {[{ href: "/coaching/asistencia", label: "Quién deja de venir", on: !marking }, { href: "/coaching/asistencia?ver=marcar", label: "Marcar", on: marking }].map((t) => (
            <Link key={t.href} href={t.href} aria-current={t.on ? "page" : undefined} className={cn("rounded-md px-3 py-1.5", t.on ? "bg-white text-gray-900 shadow-sm" : "text-gray-600")}>{t.label}</Link>
          ))}
        </nav>
      </div>
      {data ? <MarkAttendance key={data.date} data={data} base="/coaching/asistencia?ver=marcar" /> : <RiskBoard board={await getAttendanceBoard()} />}
    </div>
  )
}

export default withCoachErrors("Asistencia", AttendancePage)
