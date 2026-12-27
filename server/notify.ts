import type { PrismaClient } from "@/generated/prisma/client";
import { appUrl } from "./appUrl";
import { escapeHtml, sendEmail } from "./email";

export type NotificationType =
  | "TASK_ASSIGNED"
  | "TASK_APPROVAL_NEEDED"
  | "TASK_APPROVED"
  | "TASK_DECLINED"
  | "TASK_DONE"
  | "TASK_COMMENT"
  | "HELP_REQUESTED"
  | "HELP_RESOLVED"
  | "MEETING_SOON"
  | "MEETING_STARTED"
  | "MEETING_INVITE"
  | "TEAM_MEMBER_ADDED"
  | "PASSWORD_CHANGED"
  | "MORNING_SUMMARY";

export type NotificationPayload = {
  title: string;
  body?: string;
  /** In-app path, e.g. /dashboard/tasks?task=abc */
  link?: string;
};

const onTheWay = new Set<Promise<unknown>>();
/** Emails go out in the background, so nobody waits for them. A script that is about to stop waits here first. */
export const emailsSent = () => Promise.all(onTheWay);

/**
 * In-app notification for each user; optionally an email too. Never throws:
 * a failed notification must not fail the action that caused it.
 */
export async function notify(
  db: PrismaClient,
  {
    userIds,
    type,
    payload,
    email = false,
    excludeUserId,
  }: {
    userIds: string[];
    type: NotificationType;
    payload: NotificationPayload;
    email?: boolean;
    /** Usually the actor: nobody needs to be told about their own action. */
    excludeUserId?: string;
  },
) {
  const wanted = [...new Set(userIds)].filter((id) => id && id !== excludeUserId);
  if (wanted.length === 0) return;
  const recipients = (await db.user.findMany({ where: { id: { in: wanted }, deactivatedAt: null }, select: { id: true } })).map((u) => u.id);
  if (recipients.length === 0) return;

  try {
    await db.notification.createMany({
      data: recipients.map((userId) => ({ userId, type, payloadJson: payload })),
    });
  } catch (error) {
    console.error("[notify] failed to store notifications", error);
  }

  if (!email) return;
  try {
    const users = await db.user.findMany({
      where: { id: { in: recipients } },
      select: { email: true, name: true },
    });
    const href = `${appUrl()}${payload.link ?? "/dashboard"}`;
    const sending = Promise.all(
      users.map((user) =>
        sendEmail({
          to: user.email,
          subject: payload.title,
          html: `<div style="font-family:Inter,Arial,sans-serif;max-width:520px;color:#18181b">
  <p>Hi ${escapeHtml(user.name)},</p>
  <p style="font-size:16px;font-weight:600">${escapeHtml(payload.title)}</p>
  ${payload.body ? `<p style="white-space:pre-line">${escapeHtml(payload.body)}</p>` : ""}
  <p><a href="${href}" style="display:inline-block;background:#18181b;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Open 4DX</a></p>
</div>`,
        }).catch((error) => console.error("[notify] email failed", error)),
      ),
    );
    onTheWay.add(sending);
    void sending.finally(() => onTheWay.delete(sending));
  } catch (error) {
    console.error("[notify] email lookup failed", error);
  }
}

/** Notifications carrying this link. Those from before the Tasks page moved to /dashboard have the old address. */
const about = (link: string) => [link, link.replace("/dashboard?task=", "/dashboard/tasks?task=")].map((l) => ({ payloadJson: { path: ["link"], equals: l } }));

/**
 * A question several people were asked has been answered by one of them. Everyone
 * else's copy now says so, and stops counting as unread.
 */
export async function settleNotifications(db: PrismaClient, { type, link, title, body, orgId }: { type: NotificationType; link: string; title: string; body?: string; orgId: string }) {
  try {
    const open = await db.notification.findMany({
      where: { type, OR: about(link), user: { orgMemberships: { some: { orgId } } } },
      select: { id: true, payloadJson: true },
    });
    for (const n of open) {
      const payload = n.payloadJson as NotificationPayload & { answered?: boolean };
      if (payload.answered) continue;
      await db.notification.update({ where: { id: n.id }, data: { readAt: new Date(), payloadJson: { ...payload, title, body: body ?? payload.body ?? "", answered: true } } });
    }
  } catch (error) {
    console.error("[notify] failed to settle notifications", error);
  }
}

/** This person has looked at (or dealt with) what these were about, so they no longer count as unread. */
export async function markSeen(db: PrismaClient, userId: string, link: string) {
  const { count } = await db.notification.updateMany({ where: { userId, readAt: null, OR: about(link) }, data: { readAt: new Date() } });
  return count;
}
