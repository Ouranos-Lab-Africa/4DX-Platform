import { type NextRequest } from "next/server";
import { db } from "@/server/db";
import { requireOrg } from "@/server/apiAuth";
import { apiSuccess, apiError } from "@/server/apiResponse";

// GET /api/v1/teams — teams of the caller's organization
export async function GET(req: NextRequest) {
  const orgId = await requireOrg(req);
  if (!orgId) return apiError("UNAUTHORIZED", "You must be logged in.", 401);

  const teams = await db.team.findMany({
    where: { orgId, archivedAt: null },
    include: {
      members: { include: { user: { select: { id: true, name: true, email: true } } } },
      wigs: { where: { status: "ACTIVE" } },
    },
    orderBy: { name: "asc" },
  });
  return apiSuccess(teams);
}
