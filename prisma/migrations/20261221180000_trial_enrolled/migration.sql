-- Clase de prueba: si la persona se inscribió (true), no (false) o todavía no se sabe (null), y por qué no
ALTER TABLE "TrialClass" ADD COLUMN IF NOT EXISTS "enrolled" BOOLEAN;
ALTER TABLE "TrialClass" ADD COLUMN IF NOT EXISTS "lostReason" TEXT;
