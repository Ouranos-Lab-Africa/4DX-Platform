-- CreateEnum
CREATE TYPE "TaskRepeat" AS ENUM ('WORKDAY', 'WEEK', 'MONTH');

-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "repeat" "TaskRepeat",
ADD COLUMN     "repeatOf" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Task_repeatOf_key" ON "Task"("repeatOf");
