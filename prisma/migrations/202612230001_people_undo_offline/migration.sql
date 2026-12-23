-- AlterTable
ALTER TABLE "User" ADD COLUMN "deactivatedAt" TIMESTAMP(3),
ADD COLUMN "lastSummaryFor" TEXT;

-- CreateTable
CREATE TABLE "DeletedTask" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "deletedById" TEXT NOT NULL,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "snapshot" JSONB NOT NULL,

    CONSTRAINT "DeletedTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeviceChange" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "doneAt" TIMESTAMP(3),

    CONSTRAINT "DeviceChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DeletedTask_deletedAt_idx" ON "DeletedTask"("deletedAt");

-- CreateIndex
CREATE INDEX "DeviceChange_createdAt_idx" ON "DeviceChange"("createdAt");
