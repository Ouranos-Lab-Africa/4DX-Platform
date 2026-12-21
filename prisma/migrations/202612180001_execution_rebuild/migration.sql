-- Execution rebuild (see docs/PRODUCT_SPEC.md).
-- Keeps users, organizations, teams, memberships, invites, API keys and audit
-- history. Removes the old goal/activity/session data, which is replaced by
-- the new WIG, lead measure and task model.

-- 1. Remove old execution data (agreed to be discarded).
DELETE FROM "Commitment";
DELETE FROM "WeeklySession";
DELETE FROM "ActivityLog";
DELETE FROM "LeadMeasureOwner";
DELETE FROM "LeadMeasure";
DELETE FROM "WIG";
DELETE FROM "Notification";

-- 2. Observers become plain members (OBSERVER no longer exists).
UPDATE "TeamMembership" SET "role" = 'MEMBER' WHERE "role" = 'OBSERVER';

-- 3. Team.leadUserId becomes the single LEAD membership of each team.
UPDATE "TeamMembership" tm SET "role" = 'MEMBER'
  FROM "Team" t
  WHERE tm."teamId" = t."id" AND tm."role" = 'LEAD' AND tm."userId" <> t."leadUserId";
UPDATE "TeamMembership" tm SET "role" = 'LEAD'
  FROM "Team" t
  WHERE tm."teamId" = t."id" AND tm."userId" = t."leadUserId";
INSERT INTO "TeamMembership" ("id", "role", "userId", "teamId", "joinedAt")
  SELECT 'mig' || substr(md5(random()::text || t."id"), 1, 22), 'LEAD', t."leadUserId", t."id", CURRENT_TIMESTAMP
  FROM "Team" t
  JOIN "User" u ON u."id" = t."leadUserId"
  WHERE NOT EXISTS (
    SELECT 1 FROM "TeamMembership" tm WHERE tm."teamId" = t."id" AND tm."userId" = t."leadUserId"
  );

-- CreateEnum
CREATE TYPE "TargetType" AS ENUM ('PER_PERSON', 'TOTAL');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('AWAITING_APPROVAL', 'DECLINED', 'TODO', 'IN_PROGRESS', 'BLOCKED', 'DONE');

-- CreateEnum
CREATE TYPE "HelpRequestStatus" AS ENUM ('OPEN', 'RESOLVED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "OrgRole" ADD VALUE 'MD';
ALTER TYPE "OrgRole" ADD VALUE 'MD_ASSISTANT';

-- AlterEnum
BEGIN;
CREATE TYPE "TeamRole_new" AS ENUM ('LEAD', 'DEPUTY', 'MEMBER');
ALTER TABLE "TeamMembership" ALTER COLUMN "role" TYPE "TeamRole_new" USING ("role"::text::"TeamRole_new");
ALTER TYPE "TeamRole" RENAME TO "TeamRole_old";
ALTER TYPE "TeamRole_new" RENAME TO "TeamRole";
DROP TYPE "TeamRole_old";
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "WIGStatus_new" AS ENUM ('ACTIVE', 'ACHIEVED', 'MISSED', 'ABANDONED');
ALTER TABLE "WIG" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "WIG" ALTER COLUMN "status" TYPE "WIGStatus_new" USING ("status"::text::"WIGStatus_new");
ALTER TYPE "WIGStatus" RENAME TO "WIGStatus_old";
ALTER TYPE "WIGStatus_new" RENAME TO "WIGStatus";
DROP TYPE "WIGStatus_old";
ALTER TABLE "WIG" ALTER COLUMN "status" SET DEFAULT 'ACTIVE';
COMMIT;

-- DropForeignKey
ALTER TABLE "WIG" DROP CONSTRAINT "WIG_teamId_fkey";

-- DropForeignKey
ALTER TABLE "LeadMeasureOwner" DROP CONSTRAINT "LeadMeasureOwner_leadMeasureId_fkey";

-- DropForeignKey
ALTER TABLE "LeadMeasureOwner" DROP CONSTRAINT "LeadMeasureOwner_userId_fkey";

-- DropForeignKey
ALTER TABLE "ActivityLog" DROP CONSTRAINT "ActivityLog_leadMeasureId_fkey";

-- DropForeignKey
ALTER TABLE "ActivityLog" DROP CONSTRAINT "ActivityLog_userId_fkey";

-- DropForeignKey
ALTER TABLE "WeeklySession" DROP CONSTRAINT "WeeklySession_wigId_fkey";

-- DropForeignKey
ALTER TABLE "WeeklySession" DROP CONSTRAINT "WeeklySession_userId_fkey";

-- DropForeignKey
ALTER TABLE "Commitment" DROP CONSTRAINT "Commitment_weeklySessionId_fkey";

-- DropForeignKey
ALTER TABLE "Commitment" DROP CONSTRAINT "Commitment_linkedLeadMeasureId_fkey";

-- DropIndex
DROP INDEX "Team_leadUserId_idx";

-- DropIndex
DROP INDEX "WIG_createdByUserId_idx";

-- DropIndex
DROP INDEX "WIG_status_idx";

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "meetingDay" INTEGER,
ADD COLUMN     "meetingLink" TEXT,
ADD COLUMN     "meetingReminderSentFor" TIMESTAMP(3),
ADD COLUMN     "meetingTime" TEXT;

-- AlterTable
ALTER TABLE "Team" DROP COLUMN "leadUserId",
ADD COLUMN     "description" TEXT,
ADD COLUMN     "meetingDay" INTEGER,
ADD COLUMN     "meetingLink" TEXT,
ADD COLUMN     "meetingReminderSentFor" TIMESTAMP(3),
ADD COLUMN     "meetingTime" TEXT;

-- AlterTable
ALTER TABLE "WIG" ADD COLUMN     "orgId" TEXT NOT NULL,
ADD COLUMN     "parentWigId" TEXT,
ADD COLUMN     "valueUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "currentValue" DROP DEFAULT,
ALTER COLUMN "status" SET DEFAULT 'ACTIVE',
ALTER COLUMN "teamId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "LeadMeasure" DROP COLUMN "cadence",
DROP COLUMN "targetValue",
ADD COLUMN     "parentLeadMeasureId" TEXT,
ADD COLUMN     "target" DOUBLE PRECISION NOT NULL,
ADD COLUMN     "targetType" "TargetType" NOT NULL;

-- DropTable
DROP TABLE "LeadMeasureOwner";

-- DropTable
DROP TABLE "ActivityLog";

-- DropTable
DROP TABLE "WeeklySession";

-- DropTable
DROP TABLE "Commitment";

-- DropEnum
DROP TYPE "Cadence";

-- DropEnum
DROP TYPE "ActivityLogStatus";

-- DropEnum
DROP TYPE "SessionStatus";

-- DropEnum
DROP TYPE "CommitmentStatus";

-- DropEnum
DROP TYPE "NotDoneReason";

-- CreateTable
CREATE TABLE "Task" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "deadline" TIMESTAMP(3),
    "status" "TaskStatus" NOT NULL DEFAULT 'TODO',
    "countValue" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "declineReason" TEXT,
    "orgId" TEXT NOT NULL,
    "assigneeId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "leadMeasureId" TEXT,
    "parentTaskId" TEXT,

    CONSTRAINT "Task_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskComment" (
    "id" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "taskId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,

    CONSTRAINT "TaskComment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HelpRequest" (
    "id" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "status" "HelpRequestStatus" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "taskId" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "helperId" TEXT NOT NULL,

    CONSTRAINT "HelpRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Meeting" (
    "id" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "notes" TEXT,
    "orgId" TEXT NOT NULL,
    "teamId" TEXT,
    "startedById" TEXT NOT NULL,

    CONSTRAINT "Meeting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MeetingAttendee" (
    "meetingId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "MeetingAttendee_pkey" PRIMARY KEY ("meetingId","userId")
);

-- CreateIndex
CREATE INDEX "Task_orgId_idx" ON "Task"("orgId");

-- CreateIndex
CREATE INDEX "Task_assigneeId_status_idx" ON "Task"("assigneeId", "status");

-- CreateIndex
CREATE INDEX "Task_createdById_idx" ON "Task"("createdById");

-- CreateIndex
CREATE INDEX "Task_leadMeasureId_status_completedAt_idx" ON "Task"("leadMeasureId", "status", "completedAt");

-- CreateIndex
CREATE INDEX "Task_parentTaskId_idx" ON "Task"("parentTaskId");

-- CreateIndex
CREATE INDEX "TaskComment_taskId_idx" ON "TaskComment"("taskId");

-- CreateIndex
CREATE INDEX "HelpRequest_taskId_idx" ON "HelpRequest"("taskId");

-- CreateIndex
CREATE INDEX "HelpRequest_helperId_status_idx" ON "HelpRequest"("helperId", "status");

-- CreateIndex
CREATE INDEX "Meeting_orgId_idx" ON "Meeting"("orgId");

-- CreateIndex
CREATE INDEX "Meeting_teamId_startedAt_idx" ON "Meeting"("teamId", "startedAt");

-- CreateIndex
CREATE INDEX "MeetingAttendee_userId_idx" ON "MeetingAttendee"("userId");

-- CreateIndex
CREATE INDEX "WIG_orgId_idx" ON "WIG"("orgId");

-- CreateIndex
CREATE INDEX "WIG_parentWigId_idx" ON "WIG"("parentWigId");

-- CreateIndex
CREATE INDEX "LeadMeasure_parentLeadMeasureId_idx" ON "LeadMeasure"("parentLeadMeasureId");

-- AddForeignKey
ALTER TABLE "WIG" ADD CONSTRAINT "WIG_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WIG" ADD CONSTRAINT "WIG_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WIG" ADD CONSTRAINT "WIG_parentWigId_fkey" FOREIGN KEY ("parentWigId") REFERENCES "WIG"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WIG" ADD CONSTRAINT "WIG_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadMeasure" ADD CONSTRAINT "LeadMeasure_parentLeadMeasureId_fkey" FOREIGN KEY ("parentLeadMeasureId") REFERENCES "LeadMeasure"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_leadMeasureId_fkey" FOREIGN KEY ("leadMeasureId") REFERENCES "LeadMeasure"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_parentTaskId_fkey" FOREIGN KEY ("parentTaskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskComment" ADD CONSTRAINT "TaskComment_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskComment" ADD CONSTRAINT "TaskComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HelpRequest" ADD CONSTRAINT "HelpRequest_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HelpRequest" ADD CONSTRAINT "HelpRequest_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HelpRequest" ADD CONSTRAINT "HelpRequest_helperId_fkey" FOREIGN KEY ("helperId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Meeting" ADD CONSTRAINT "Meeting_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Meeting" ADD CONSTRAINT "Meeting_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Meeting" ADD CONSTRAINT "Meeting_startedById_fkey" FOREIGN KEY ("startedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeetingAttendee" ADD CONSTRAINT "MeetingAttendee_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "Meeting"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeetingAttendee" ADD CONSTRAINT "MeetingAttendee_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

