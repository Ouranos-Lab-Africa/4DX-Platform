-- CreateEnum
CREATE TYPE "ResultOutcome" AS ENUM ('CLAIMED', 'CONFIRMED', 'LOST');

-- AlterTable
ALTER TABLE "Task" ADD COLUMN "outcome" "ResultOutcome",
ADD COLUMN "resultNote" TEXT,
ADD COLUMN "outcomeCheckedBy" TEXT;

-- Results that already moved a goal stay counted.
UPDATE "Task" SET "outcome" = 'CONFIRMED' WHERE "status" = 'DONE' AND "wigId" IS NOT NULL;
