-- Controles de nutrición: cada vez que el alumno pasa control con la nutricionista (fecha, medidas, hallazgos y
-- comentario), con lo que se recomienda al entrenador y si el entrenador ya lo revisó.
CREATE TABLE IF NOT EXISTS "NutritionCheck" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "weight" DOUBLE PRECISION,
    "bodyFat" DOUBLE PRECISION,
    "muscleMass" DOUBLE PRECISION,
    "findings" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "comment" TEXT,
    "trainingAction" TEXT NOT NULL DEFAULT 'MANTENER',
    "createdBy" TEXT,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NutritionCheck_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "NutritionCheck_clientId_date_idx" ON "NutritionCheck"("clientId", "date");
DO $$ BEGIN
  ALTER TABLE "NutritionCheck" ADD CONSTRAINT "NutritionCheck_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
