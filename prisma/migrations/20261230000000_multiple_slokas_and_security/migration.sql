-- Many slokas instead of one journey per user, and an app-managed passcode.
-- Every existing journey, day, tap, reminder schedule and subscription is
-- kept: data is copied into its new home before an old column is dropped.
-- PostgreSQL runs this file as one transaction, so it applies fully or not at all.

-- 1. Slokas ------------------------------------------------------------------
CREATE TYPE "SlokaStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

CREATE TABLE "Sloka" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "text" TEXT NOT NULL DEFAULT '',
    "script" "SlokaScript" NOT NULL DEFAULT 'SANSKRIT',
    "description" TEXT NOT NULL DEFAULT '',
    "icon" TEXT NOT NULL DEFAULT 'om',
    "status" "SlokaStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Sloka_pkey" PRIMARY KEY ("id")
);

-- Journeys with exactly the same sloka become one sloka's history. Any
-- difference in name, text or script keeps them apart, so nothing is lost.
INSERT INTO "Sloka" ("id", "userId", "name", "text", "script", "status", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, "userId", "slokaName", "slokaText", "slokaScript",
       (CASE WHEN bool_or("status" = 'ACTIVE') THEN 'ACTIVE' ELSE 'ARCHIVED' END)::"SlokaStatus",
       min("createdAt"), CURRENT_TIMESTAMP
FROM "Journey"
GROUP BY "userId", "slokaName", "slokaText", "slokaScript";

ALTER TABLE "Journey" ADD COLUMN "slokaId" TEXT;
UPDATE "Journey" j SET "slokaId" = s."id"
FROM "Sloka" s
WHERE s."userId" = j."userId" AND s."name" = j."slokaName"
  AND s."text" = j."slokaText" AND s."script" = j."slokaScript";
ALTER TABLE "Journey" ALTER COLUMN "slokaId" SET NOT NULL;

-- 2. Reminders, one schedule per sloka ---------------------------------------
CREATE TABLE "SlokaReminder" (
    "slokaId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "mode" "ReminderMode" NOT NULL DEFAULT 'INTERVAL',
    "intervalMinutes" INTEGER NOT NULL DEFAULT 180,
    "startMinute" INTEGER NOT NULL DEFAULT 420,
    "endMinute" INTEGER NOT NULL DEFAULT 1320,
    "customTimes" INTEGER[] DEFAULT ARRAY[420, 600, 780, 960, 1140, 1320]::INTEGER[],
    "soundEnabled" BOOLEAN NOT NULL DEFAULT true,
    "vibrationEnabled" BOOLEAN NOT NULL DEFAULT true,
    "message" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SlokaReminder_pkey" PRIMARY KEY ("slokaId")
);
INSERT INTO "SlokaReminder" ("slokaId", "enabled", "mode", "intervalMinutes", "startMinute", "endMinute", "customTimes", "soundEnabled", "vibrationEnabled", "updatedAt")
SELECT s."id", r."enabled", r."mode", r."intervalMinutes", r."startMinute", r."endMinute", r."customTimes", r."soundEnabled", r."vibrationEnabled", r."updatedAt"
FROM "Sloka" s JOIN "ReminderSettings" r ON r."userId" = s."userId";
DROP TABLE "ReminderSettings";

-- Past deliveries belong to the sloka in progress, or else the latest one.
ALTER TABLE "ReminderDelivery" ADD COLUMN "slokaId" TEXT;
UPDATE "ReminderDelivery" d SET "slokaId" = (
    SELECT s."id" FROM "Sloka" s WHERE s."userId" = d."userId"
    ORDER BY (s."status" = 'ACTIVE') DESC, s."createdAt" DESC LIMIT 1
);
DELETE FROM "ReminderDelivery" WHERE "slokaId" IS NULL;
ALTER TABLE "ReminderDelivery" ALTER COLUMN "slokaId" SET NOT NULL;
ALTER TABLE "ReminderDelivery" DROP CONSTRAINT "ReminderDelivery_userId_fkey";
DROP INDEX "ReminderDelivery_userId_date_slot_key";
ALTER TABLE "ReminderDelivery" DROP COLUMN "userId";

-- 3. The journey no longer carries the sloka or the user ----------------------
DROP INDEX "Journey_one_active_per_user";
DROP INDEX "Journey_userId_status_idx";
ALTER TABLE "Journey" DROP CONSTRAINT "Journey_userId_fkey";
ALTER TABLE "Journey" DROP COLUMN "slokaName", DROP COLUMN "slokaText", DROP COLUMN "slokaScript", DROP COLUMN "userId";

CREATE TABLE "JourneyPause" (
    "id" TEXT NOT NULL,
    "journeyId" TEXT NOT NULL,
    "startedOn" DATE NOT NULL,
    "endedOn" DATE,
    CONSTRAINT "JourneyPause_pkey" PRIMARY KEY ("id")
);

-- 4. Passcode, sessions and attempt limits ------------------------------------
CREATE TABLE "AppSecurity" (
    "userId" TEXT NOT NULL,
    "passcodeHash" TEXT,
    "numeric" BOOLEAN NOT NULL DEFAULT false,
    "autoLockMinutes" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AppSecurity_pkey" PRIMARY KEY ("userId")
);
CREATE TABLE "AppSession" (
    "tokenHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "viaRecovery" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastActiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AppSession_pkey" PRIMARY KEY ("tokenHash")
);
CREATE TABLE "AuthThrottle" (
    "key" TEXT NOT NULL,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "lastFailure" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedUntil" TIMESTAMP(3),
    CONSTRAINT "AuthThrottle_pkey" PRIMARY KEY ("key")
);

-- 5. Indexes and relations ----------------------------------------------------
CREATE INDEX "Sloka_userId_status_idx" ON "Sloka"("userId", "status");
CREATE INDEX "Journey_slokaId_status_idx" ON "Journey"("slokaId", "status");
CREATE INDEX "JourneyPause_journeyId_idx" ON "JourneyPause"("journeyId");
CREATE INDEX "AppSession_userId_idx" ON "AppSession"("userId");
CREATE UNIQUE INDEX "ReminderDelivery_slokaId_date_slot_key" ON "ReminderDelivery"("slokaId", "date", "slot");

-- One active journey per sloka, and one open pause per journey, even under
-- concurrent requests.
CREATE UNIQUE INDEX "Journey_one_active_per_sloka" ON "Journey"("slokaId") WHERE "status" = 'ACTIVE';
CREATE UNIQUE INDEX "JourneyPause_one_open" ON "JourneyPause"("journeyId") WHERE "endedOn" IS NULL;

ALTER TABLE "Sloka" ADD CONSTRAINT "Sloka_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Journey" ADD CONSTRAINT "Journey_slokaId_fkey" FOREIGN KEY ("slokaId") REFERENCES "Sloka"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "JourneyPause" ADD CONSTRAINT "JourneyPause_journeyId_fkey" FOREIGN KEY ("journeyId") REFERENCES "Journey"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SlokaReminder" ADD CONSTRAINT "SlokaReminder_slokaId_fkey" FOREIGN KEY ("slokaId") REFERENCES "Sloka"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReminderDelivery" ADD CONSTRAINT "ReminderDelivery_slokaId_fkey" FOREIGN KEY ("slokaId") REFERENCES "Sloka"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AppSecurity" ADD CONSTRAINT "AppSecurity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AppSession" ADD CONSTRAINT "AppSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
