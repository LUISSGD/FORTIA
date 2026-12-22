import { createHmac, timingSafeEqual } from "node:crypto"

// Enlaces de corta duración para mostrar una pantalla de la app dentro de Fortia Chats (iframe).
// El bot los firma con la misma clave que usa para las rutas de integración; la clave nunca llega al navegador.
// Formato: "<vence en segundos>.<HMAC-SHA256 de "embed:<pantalla>:<vence>">"

const MAX_AGE = 5 * 60

export function validEmbedToken(screen: string, token: unknown): boolean {
  const key = process.env.INTEGRATION_API_KEY
  if (!key || typeof token !== "string") return false
  const [exp, sig] = token.split(".")
  if (!/^\d{10}$/.test(exp) || !/^[0-9a-f]{64}$/.test(sig ?? "")) return false
  const left = Number(exp) - Date.now() / 1000
  if (left < 0 || left > MAX_AGE) return false
  const good = createHmac("sha256", key).update(`embed:${screen}:${exp}`).digest()
  return timingSafeEqual(good, Buffer.from(sig, "hex"))
}
