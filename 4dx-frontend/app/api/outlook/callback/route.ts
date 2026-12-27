import { NextResponse, type NextRequest } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "../../../../../server/authOptions";
import { appUrl } from "../../../../../server/appUrl";
import { finishLink } from "../../../../../server/outlook";
import { adminOrg, noteLinked } from "../../../../../server/linkOutlook";

/** Microsoft sends the Admin back here with a one-time code. */
export async function GET(req: NextRequest) {
  const site = appUrl();
  const back = (how: string) => {
    const res = NextResponse.redirect(`${site}/dashboard/admin?tab=connections&outlook=${how}`);
    res.cookies.set("4dx-outlook", "", { path: "/api/outlook", maxAge: 0 });
    return res;
  };
  const admin = await adminOrg(await getServerSession(authOptions));
  if (!admin) return back("failed");
  const q = req.nextUrl.searchParams;
  const [state, verifier] = (req.cookies.get("4dx-outlook")?.value ?? "").split(".");
  // Only the browser that started this may finish it.
  if (!state || !verifier || q.get("state") !== state) return back("failed");
  if (q.get("error")) {
    const why = `${q.get("error")} ${q.get("error_description") ?? ""}`;
    return back(/AADSTS(90094|90095|65001)|admin/i.test(why) ? "admin" : /access_denied|cancel/i.test(why) ? "cancelled" : "failed");
  }
  try {
    const email = await finishLink({ orgId: admin.orgId, code: q.get("code") ?? "", verifier, site });
    await noteLinked(admin, email);
    return back("linked");
  } catch (error) {
    console.error("[outlook] linking failed:", error instanceof Error ? error.message : error);
    return back("failed");
  }
}
