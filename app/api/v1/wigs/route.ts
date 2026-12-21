import { type NextRequest } from "next/server";
import { db } from "@/server/db";
import { requireOrg } from "@/server/apiAuth";
import { apiSuccess, apiError } from "@/server/apiResponse";

// GET /api/v1/wigs            → company goals
// GET /api/v1/wigs?teamSlug=x → that team's goals
export async function GET(req: NextRequest) {
  const orgId = await requireOrg(req);
  if (!orgId) return apiError("UNAUTHORIZED", "You must be logged in.", 401);

  const teamSlug = req.nextUrl.searchParams.get("teamSlug");
  let teamId: string | null = null;
  if (teamSlug) {
    const team = await db.team.findFirst({ where: { slug: teamSlug, orgId } });
    if (!team) return apiError("NOT_FOUND", "Team not found.", 404);
    teamId = team.id;
  }

  const wigs = await db.wIG.findMany({
    where: { orgId, teamId },
    include: { leadMeasures: { where: { archivedAt: null } } },
    orderBy: { createdAt: "desc" },
  });
  return apiSuccess(wigs);
}
