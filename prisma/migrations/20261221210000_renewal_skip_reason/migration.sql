-- Por qué no renueva (y quién lo anotó)
ALTER TABLE "RenewalProjectionSkip" ADD COLUMN IF NOT EXISTS "reason" TEXT;
ALTER TABLE "RenewalProjectionSkip" ADD COLUMN IF NOT EXISTS "createdByName" TEXT;
