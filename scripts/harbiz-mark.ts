// Marca que las rutinas de Harbiz se acaban de leer y copiar a Fortia (se muestra en Vencimientos → Programas).
// npx tsx --env-file=.env scripts/harbiz-mark.ts
import { setSetting, HARBIZ_SYNC_AT, limaStamp } from "../src/lib/app-settings"
const now = new Date()
setSetting(HARBIZ_SYNC_AT, now.toISOString()).then(() => console.log("Actualizado al", limaStamp(now))).catch((e) => console.error("No se pudo guardar:", e.message)).finally(() => process.exit(0))
