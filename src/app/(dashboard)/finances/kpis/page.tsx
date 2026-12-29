import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { getSessionModules } from "@/lib/staff-access-server"
import { getSalesBoard } from "@/lib/finance/sales-goals"
import { buildKpis } from "@/lib/finance/kpis"
import KpiPanel from "@/components/finance/KpiPanel"

export const dynamic = "force-dynamic"

// KPIs: solo el administrador (muestra la caja y la deuda).
export default async function KpisPage() {
  if ((await getSessionModules(await auth())) !== null) redirect("/sin-acceso")
  const board = await getSalesBoard()
  return (
    <main className="flex-1 p-3 pb-24 md:p-6">
      <KpiPanel groups={buildKpis(board)} today={board.today} />
    </main>
  )
}
