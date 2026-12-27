import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "../../../../../server/authOptions";
import { appUrl } from "../../../../../server/appUrl";
import { startLink } from "../../../../../server/outlook";
import { adminOrg } from "../../../../../server/linkOutlook";

/** Sends the Admin to Microsoft to choose the mailbox. */
export async function GET() {
  const site = appUrl();
  const admin = await adminOrg(await getServerSession(authOptions));
  if (!admin) return NextResponse.redirect(`${site}/dashboard/admin?tab=connections`);
  const link = startLink(site);
  if (!link) return NextResponse.redirect(`${site}/dashboard/admin?tab=connections&outlook=notready`);
  const res = NextResponse.redirect(link.url);
  // Lax, not strict: it has to come back with the visit from Microsoft.
  res.cookies.set("4dx-outlook", `${link.state}.${link.verifier}`, { httpOnly: true, sameSite: "lax", secure: site.startsWith("https:"), path: "/api/outlook", maxAge: 600 });
  return res;
}
