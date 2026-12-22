-- AlterTable
ALTER TABLE "GoalEntry" ADD COLUMN "needsCheck" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "checkedBy" TEXT;
