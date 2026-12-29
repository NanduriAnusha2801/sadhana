-- CreateEnum
CREATE TYPE "Theme" AS ENUM ('LIGHT', 'DARK', 'SYSTEM');

-- CreateEnum
CREATE TYPE "JourneyStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "SlokaScript" AS ENUM ('TELUGU', 'SANSKRIT', 'ENGLISH');

-- CreateEnum
CREATE TYPE "CountKind" AS ENUM ('ADD', 'UNDO');

-- CreateEnum
CREATE TYPE "ReminderMode" AS ENUM ('INTERVAL', 'CUSTOM');

-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('SENDING', 'SENT', 'FAILED');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "theme" "Theme" NOT NULL DEFAULT 'LIGHT',
    "soundEnabled" BOOLEAN NOT NULL DEFAULT true,
    "vibrationEnabled" BOOLEAN NOT NULL DEFAULT true,
    "quickAddEnabled" BOOLEAN NOT NULL DEFAULT false,
    "quickAddAmounts" INTEGER[] DEFAULT ARRAY[10, 27, 54, 108]::INTEGER[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Journey" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "slokaName" TEXT NOT NULL,
    "slokaText" TEXT NOT NULL DEFAULT '',
    "slokaScript" "SlokaScript" NOT NULL DEFAULT 'SANSKRIT',
    "totalDays" INTEGER NOT NULL,
    "dailyTarget" INTEGER NOT NULL,
    "allowExtra" BOOLEAN NOT NULL DEFAULT false,
    "startDate" DATE NOT NULL,
    "status" "JourneyStatus" NOT NULL DEFAULT 'ACTIVE',
    "archivedOn" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Journey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DailyPractice" (
    "id" TEXT NOT NULL,
    "journeyId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "target" INTEGER NOT NULL,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DailyPractice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CountEvent" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "practiceId" TEXT NOT NULL,
    "kind" "CountKind" NOT NULL,
    "applied" INTEGER NOT NULL,
    "undoneAt" TIMESTAMP(3),
    "tappedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CountEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReminderSettings" (
    "userId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "mode" "ReminderMode" NOT NULL DEFAULT 'INTERVAL',
    "intervalMinutes" INTEGER NOT NULL DEFAULT 180,
    "startMinute" INTEGER NOT NULL DEFAULT 420,
    "endMinute" INTEGER NOT NULL DEFAULT 1320,
    "customTimes" INTEGER[] DEFAULT ARRAY[420, 600, 780, 960, 1140, 1320]::INTEGER[],
    "soundEnabled" BOOLEAN NOT NULL DEFAULT true,
    "vibrationEnabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReminderSettings_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "userAgent" TEXT NOT NULL DEFAULT '',
    "failureCount" INTEGER NOT NULL DEFAULT 0,
    "lastSuccessAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReminderDelivery" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "slot" INTEGER NOT NULL,
    "status" "DeliveryStatus" NOT NULL DEFAULT 'SENDING',
    "attempts" INTEGER NOT NULL DEFAULT 1,
    "claimedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReminderDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_key_key" ON "User"("key");

-- CreateIndex
CREATE INDEX "Journey_userId_status_idx" ON "Journey"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "DailyPractice_journeyId_date_key" ON "DailyPractice"("journeyId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "CountEvent_seq_key" ON "CountEvent"("seq");

-- CreateIndex
CREATE INDEX "CountEvent_practiceId_seq_idx" ON "CountEvent"("practiceId", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");

-- CreateIndex
CREATE INDEX "PushSubscription_userId_idx" ON "PushSubscription"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ReminderDelivery_userId_date_slot_key" ON "ReminderDelivery"("userId", "date", "slot");

-- AddForeignKey
ALTER TABLE "Journey" ADD CONSTRAINT "Journey_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailyPractice" ADD CONSTRAINT "DailyPractice_journeyId_fkey" FOREIGN KEY ("journeyId") REFERENCES "Journey"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CountEvent" ADD CONSTRAINT "CountEvent_practiceId_fkey" FOREIGN KEY ("practiceId") REFERENCES "DailyPractice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderSettings" ADD CONSTRAINT "ReminderSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderDelivery" ADD CONSTRAINT "ReminderDelivery_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Only one active journey per user, even under concurrent requests.
CREATE UNIQUE INDEX "Journey_one_active_per_user" ON "Journey"("userId") WHERE "status" = 'ACTIVE';

-- Last line of defence: a bug can never store a negative count.
ALTER TABLE "DailyPractice" ADD CONSTRAINT "DailyPractice_count_nonnegative" CHECK ("count" >= 0);
