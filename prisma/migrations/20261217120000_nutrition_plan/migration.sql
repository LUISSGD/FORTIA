-- Plan de nutrición del cliente (mensual, trimestral, semestral) con su inicio y fin, para ver sus vencimientos
CREATE TABLE IF NOT EXISTS "NutritionPlan" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "nutritionStart" TIMESTAMP(3),
    "nutritionEnd" TIMESTAMP(3) NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NutritionPlan_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "NutritionPlan_clientId_idx" ON "NutritionPlan"("clientId");
DO $$ BEGIN
  ALTER TABLE "NutritionPlan" ADD CONSTRAINT "NutritionPlan_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
