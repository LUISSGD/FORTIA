import type { Metadata } from "next"
import { getBusinessPanel } from "@/lib/finance/business-panel"
import { validEmbedToken } from "@/lib/integrations/embed"
import BusinessPanel from "@/components/finance/BusinessPanel"

export const dynamic = "force-dynamic"
export const metadata: Metadata = { title: "Panel del negocio", robots: { index: false, follow: false }, referrer: "no-referrer" }

// Panel del negocio dentro de Fortia Chats. No usa la sesión de la app: entra con un enlace firmado por el bot,
// que solo se lo da a los usuarios de INBOX_PANEL. Sin enlaces a otras pantallas (ahí no hay sesión).
export default async function EmbedPanelPage({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  if (!validEmbedToken("panel", (await searchParams).t)) {
    return <main className="p-6 text-center text-gray-700">Este enlace venció. Vuelve a abrir el panel desde Fortia Chats.</main>
  }
  return (
    <main className="flex-1 bg-gray-50 p-3 pb-10 md:p-6">
      <BusinessPanel data={await getBusinessPanel({ hidePayroll: true })} embedded />
    </main>
  )
}
