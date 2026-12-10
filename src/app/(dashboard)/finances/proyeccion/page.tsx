import { redirect } from "next/navigation"

// La Proyección quedó dentro de Renovaciones (mismo cálculo por mes, más el historial y la demora en renovar).
export default function ProyeccionPage() {
  redirect("/finances/renovaciones")
}
