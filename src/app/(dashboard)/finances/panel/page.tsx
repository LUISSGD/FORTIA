import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { getSessionModules } from "@/lib/staff-access-server"
import { getBusinessPanel } from "@/lib/finance/business-panel"
import BusinessPanel from "@/components/finance/BusinessPanel"

export const dynamic = "force-dynamic"

// Panel del negocio: solo el administrador (muestra el detalle de las obligaciones).
export default async function PanelPage() {
  if ((await getSessionModules(await auth())) !== null) redirect("/sin-acceso")
  return (
    <main className="flex-1 p-3 pb-24 md:p-6">
      <BusinessPanel data={await getBusinessPanel()} />
    </main>
  )
}
