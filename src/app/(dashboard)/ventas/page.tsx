import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { getSessionModules } from "@/lib/staff-access-server"
import { getSalesBoard } from "@/lib/finance/sales-goals"
import SalesBoard from "@/components/finance/SalesBoard"

export const dynamic = "force-dynamic"

// Objetivos de ventas: cuánto hay que vender cada mes para cubrir las obligaciones, retención y clases de prueba.
export default async function VentasPage() {
  const modules = await getSessionModules(await auth())
  const isAdmin = modules === null
  if (!isAdmin && !modules.includes("sales")) redirect("/sin-acceso")
  return (
    <main className="flex-1 p-3 pb-24 md:p-6">
      <SalesBoard data={await getSalesBoard()} isAdmin={isAdmin} canOpenClients={isAdmin || modules.includes("clients")} />
    </main>
  )
}
