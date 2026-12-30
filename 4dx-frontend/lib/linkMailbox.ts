import type { Session } from "next-auth";
import { getServerSession } from "next-auth";
import { NextResponse, type NextRequest } from "next/server";
import type { MailboxKind } from "../../src/generated/prisma/client";
import { appUrl } from "../../server/appUrl";
import { auditLog } from "../../server/audit";
import { authOptions } from "../../server/authOptions";
import { db } from "../../server/db";
import { finishLink, mailPath, NotAllowed, startLink } from "../../server/mailbox";

const TAB = "/dashboard/admin?tab=connections";
const cookie = (kind: MailboxKind) => `4dx-${kind.toLowerCase()}`;

/** The company this signed-in person is Admin of, or null. */
async function adminOrg(session: Session | null) {
  const userId = (session?.user as { id?: string } | undefined)?.id;
  if (!userId) return null;
  const m = await db.orgMembership.findFirst({ where: { userId, user: { deactivatedAt: null } }, orderBy: { id: "asc" }, select: { orgId: true, role: true } });
  return m?.role === "ADMIN" ? { userId, orgId: m.orgId } : null;
}

/** Sends the Admin to Microsoft or Google to choose the mailbox. */
export async function goLink(kind: MailboxKind) {
  const site = appUrl();
  if (!(await adminOrg(await getServerSession(authOptions)))) return NextResponse.redirect(`${site}${TAB}`);
  const link = startLink(kind, site);
  if (!link) return NextResponse.redirect(`${site}${TAB}&mail=notready&from=${kind}`);
  const res = NextResponse.redirect(link.url);
  // Lax, not strict: it has to come back with the visit from Microsoft or Google.
  res.cookies.set(cookie(kind), `${link.state}.${link.verifier}`, { httpOnly: true, sameSite: "lax", secure: site.startsWith("https:"), path: mailPath(kind), maxAge: 600 });
  return res;
}

/** They send the Admin back here with a one-time code. Until it all works, the mailbox from before stays. */
export async function comeBack(kind: MailboxKind, req: NextRequest) {
  const site = appUrl();
  const back = (how: string) => {
    const res = NextResponse.redirect(`${site}${TAB}&mail=${how}&from=${kind}`);
    res.cookies.set(cookie(kind), "", { path: mailPath(kind), maxAge: 0 });
    return res;
  };
  const admin = await adminOrg(await getServerSession(authOptions));
  if (!admin) return back("failed");
  const q = req.nextUrl.searchParams;
  const [state, verifier] = (req.cookies.get(cookie(kind))?.value ?? "").split(".");
  // Only the browser that started this may finish it.
  if (!state || !verifier || q.get("state") !== state) return back("failed");
  if (q.get("error")) {
    const why = `${q.get("error")} ${q.get("error_description") ?? ""}`;
    return back(kind === "OUTLOOK" && /AADSTS(90094|90095|65001)|admin/i.test(why) ? "admin" : /access_denied|cancel/i.test(why) ? "cancelled" : "failed");
  }
  try {
    const email = await finishLink(kind, { orgId: admin.orgId, code: q.get("code") ?? "", verifier, site });
    await auditLog({ db, actorUserId: admin.userId, entityType: "Mailbox", entityId: admin.orgId, action: `${kind}_LINKED`, after: { email } });
    return back("linked");
  } catch (error) {
    console.error(`[mailbox] linking ${kind} failed:`, error instanceof Error ? error.message : error);
    return back(error instanceof NotAllowed ? "unticked" : "failed");
  }
}
