// Vista previa de los avisos de renovación que enviaría el bot de WhatsApp (servidor propio, repo fortia-whatsapp).
// El bot calcula la lista con sus mismas reglas de envío y no envía nada al pedirla.

export type BotPreviewItem = {
  clientId: string
  name: string
  phone: string | null
  plan: string | null
  step: "PRE" | "DUE" | "LATE" | "REACTIVATE" | string
  stepLabel: string
  daysLeft: number | null
  send: boolean
  reason?: string
  withLink?: boolean
  amount?: number | null
  channel?: "plantilla" | "mensaje"
  template?: string | null
  message?: string
}

export type BotPreview = {
  enabled: boolean
  schedule: string
  skipPlans: string[]
  generatedAt: string
  items: BotPreviewItem[]
}

export const BOT_URL = (process.env.BOT_URL || "https://136-116-228-125.sslip.io").replace(/\/$/, "")

export async function fetchBotPreview(): Promise<{ data?: BotPreview; error?: string }> {
  const key = process.env.INTEGRATION_API_KEY
  if (!key) return { error: "Falta la clave INTEGRATION_API_KEY en Vercel." }
  try {
    const res = await fetch(`${BOT_URL}/integrations/renewals-preview`, {
      headers: { "x-api-key": key },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    })
    if (res.status === 404) return { error: "El bot todavía no tiene esta función: instala su última actualización." }
    if (!res.ok) return { error: `El bot respondió con un error (${res.status}).` }
    return { data: (await res.json()) as BotPreview }
  } catch {
    return { error: "No se pudo conectar con el bot. Revisa que el servidor esté encendido." }
  }
}
