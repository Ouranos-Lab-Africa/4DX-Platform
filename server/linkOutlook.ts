import type { Session } from "next-auth";
import { db } from "./db";
import { auditLog } from "./audit";

type AdminOf = { userId: string; orgId: string };

/** The company this signed-in person is Admin of, or null. */
export async function adminOrg(session: Session | null): Promise<AdminOf | null> {
  const userId = (session?.user as { id?: string } | undefined)?.id;
  if (!userId) return null;
  const m = await db.orgMembership.findFirst({ where: { userId, user: { deactivatedAt: null } }, orderBy: { id: "asc" }, select: { orgId: true, role: true } });
  return m?.role === "ADMIN" ? { userId, orgId: m.orgId } : null;
}

export const noteLinked = (admin: AdminOf, email: string) => auditLog({ db, actorUserId: admin.userId, entityType: "Mailbox", entityId: admin.orgId, action: "OUTLOOK_LINKED", after: { email } });
