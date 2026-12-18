import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { staffHome } from "@/lib/staff-access"
import { getStaffModules } from "@/lib/staff-access-server"
import { isMobileAgent, mobileHome } from "@/lib/hub"

export default async function HomePage() {
  const session = await auth()
  const role = session?.user?.role
  const modules = role === "USER" ? await getStaffModules(session?.user?.id) : []
  // En el celular (también con la app instalada) se abre el Inicio con todos los módulos; en la computadora, la pantalla de siempre
  if (isMobileAgent((await headers()).get("user-agent"))) {
    const home = mobileHome(role, modules)
    if (home) redirect(home)
  }
  if (role === "USER") redirect(staffHome(modules))
  if (role === "TRAINER") redirect("/trainer/hoy")
  if (role === "NUTRITIONIST") redirect("/nutrition")
  redirect(role === "CLIENT" ? "/app" : "/dashboard")
}
