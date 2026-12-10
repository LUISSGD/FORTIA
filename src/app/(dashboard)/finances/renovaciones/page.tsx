import { getRenewalCycles } from "@/lib/finance/renewal-cycles"
import { TRAINERS, UNASSIGNED_TRAINER } from "@/lib/trainers"
import RenewalsBoard from "@/components/finance/RenewalsBoard"

export const dynamic = "force-dynamic"

// Renovaciones: un solo lugar para ver qué vence, quién renovó, cuánto tardó y qué se perdió (membresías y personalizados).
export default async function RenovacionesPage() {
  const { cycles, today, rate } = await getRenewalCycles()
  const trainers = [...TRAINERS.map((t) => t.name as string), UNASSIGNED_TRAINER.name]
  return (
    <main className="flex-1 p-3 pb-24 md:p-6">
      <RenewalsBoard cycles={cycles} today={today} rate={rate} trainers={trainers} />
    </main>
  )
}
