import { requireTrainerPage } from "@/lib/coaching/auth"
import { hubSections } from "@/lib/hub"
import ModuleHub from "@/components/hub/ModuleHub"

export const dynamic = "force-dynamic"
export const metadata = { title: "Inicio — FORTIA Coach" }

/** Inicio del celular para el entrenador: sus pantallas agrupadas, como en el resto de la app. */
export default async function TrainerInicioPage() {
  const session = await requireTrainerPage()
  return <ModuleHub name={session.user?.name ?? ""} sections={hubSections("TRAINER")} canPush />
}
