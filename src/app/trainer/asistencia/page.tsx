import { requireTrainerPage } from "@/lib/coaching/auth"
import { getMarkList, markableDay } from "@/lib/coaching/attendance"
import { todayYmd } from "@/lib/coaching/dates"
import { withCoachErrors } from "@/components/coaching/withCoachErrors"
import MarkAttendance from "@/components/coaching/attendance/MarkAttendance"

export const dynamic = "force-dynamic"

async function TrainerAttendancePage({ searchParams }: PageProps<"/trainer/asistencia">) {
  await requireTrainerPage()
  const data = await getMarkList(markableDay((await searchParams).dia) ?? todayYmd())
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Asistencia</h1>
        <p className="text-sm text-gray-600">Toca a cada alumno que viste en el gimnasio. A los que no vinieron, déjalos sin marcar.</p>
      </div>
      <MarkAttendance key={data.date} data={data} base="/trainer/asistencia" />
    </div>
  )
}

export default withCoachErrors("Asistencia", TrainerAttendancePage)
