import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { getSessionModules } from "@/lib/staff-access-server"
import { hubSections } from "@/lib/hub"
import ModuleHub from "@/components/hub/ModuleHub"

export const dynamic = "force-dynamic"
export const metadata = { title: "Inicio — FORTIA" }

/** Inicio del celular para el administrador y el staff: todos los módulos a un toque, agrupados por lo que se quiere hacer. */
export default async function InicioPage() {
  const session = await auth()
  const role = session?.user?.role
  if (role !== "ADMIN" && role !== "USER") redirect("/")
  const modules = (await getSessionModules(session)) ?? []
  // El staff no puede suscribirse a avisos push (la ruta se lo niega): no se le ofrece
  return <ModuleHub name={session?.user?.name ?? ""} sections={hubSections(role, modules)} canPush={role === "ADMIN"} />
}
