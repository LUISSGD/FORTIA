-- Asistencia al gimnasio marcada por los entrenadores (una fila por alumno y día que vino) y a quién ya se le
-- escribió porque dejó de venir. Solo agrega tablas.
CREATE TABLE IF NOT EXISTS "GymVisit" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "markedByName" TEXT,
    "markedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GymVisit_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "GymVisit_clientId_date_key" ON "GymVisit"("clientId", "date");
CREATE INDEX IF NOT EXISTS "GymVisit_date_idx" ON "GymVisit"("date");
DO $$ BEGIN
  ALTER TABLE "GymVisit" ADD CONSTRAINT "GymVisit_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "AttendanceContact" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "createdByName" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AttendanceContact_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "AttendanceContact_clientId_at_idx" ON "AttendanceContact"("clientId", "at");
DO $$ BEGIN
  ALTER TABLE "AttendanceContact" ADD CONSTRAINT "AttendanceContact_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
