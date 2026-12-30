-- CreateEnum
CREATE TYPE "MailboxKind" AS ENUM ('OUTLOOK', 'GMAIL');

-- AlterTable
ALTER TABLE "Mailbox" ADD COLUMN     "kind" "MailboxKind" NOT NULL DEFAULT 'OUTLOOK';
