-- CreateEnum
CREATE TYPE "GoalSource" AS ENUM ('CONFIRM', 'TASKS', 'TEAM_GOALS');

-- AlterTable: existing goals keep being updated by a person until someone changes that.
ALTER TABLE "WIG" ADD COLUMN "source" "GoalSource" NOT NULL DEFAULT 'CONFIRM',
ADD COLUMN "confirmerId" TEXT,
ADD COLUMN "addsToParent" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Task" ADD COLUMN "wigId" TEXT;

-- CreateTable
CREATE TABLE "GoalEntry" (
    "id" TEXT NOT NULL,
    "delta" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "wigId" TEXT NOT NULL,
    "viaWigId" TEXT,
    "taskId" TEXT,
    "userId" TEXT,

    CONSTRAINT "GoalEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GoalEntry_wigId_createdAt_idx" ON "GoalEntry"("wigId", "createdAt");
CREATE UNIQUE INDEX "GoalEntry_taskId_wigId_key" ON "GoalEntry"("taskId", "wigId");

-- AddForeignKey
ALTER TABLE "WIG" ADD CONSTRAINT "WIG_confirmerId_fkey" FOREIGN KEY ("confirmerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Task" ADD CONSTRAINT "Task_wigId_fkey" FOREIGN KEY ("wigId") REFERENCES "WIG"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "GoalEntry" ADD CONSTRAINT "GoalEntry_wigId_fkey" FOREIGN KEY ("wigId") REFERENCES "WIG"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GoalEntry" ADD CONSTRAINT "GoalEntry_viaWigId_fkey" FOREIGN KEY ("viaWigId") REFERENCES "WIG"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "GoalEntry" ADD CONSTRAINT "GoalEntry_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "GoalEntry" ADD CONSTRAINT "GoalEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
