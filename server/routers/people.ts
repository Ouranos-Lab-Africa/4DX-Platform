import { router, actorProcedure } from "../trpc";
import { assignMode, describeAssignRule } from "../access";

export const peopleRouter = router({
  /**
   * Everyone in the organization, with how the current user may assign to
   * them ("SELF" | "DIRECT" | "APPROVAL" | null). Used by the assignee and
   * "ask for help" pickers.
   */
  list: actorProcedure.query(async ({ ctx }) => {
    const { actor, db } = ctx;
    const members = await db.orgMembership.findMany({
      where: { orgId: actor.orgId, user: { deactivatedAt: null } },
      select: {
        role: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            teamMemberships: {
              where: { team: { archivedAt: null } },
              select: { role: true, teamId: true, team: { select: { id: true, name: true } } },
            },
          },
        },
      },
      orderBy: { user: { name: "asc" } },
    });

    return {
      rule: describeAssignRule(actor),
      people: members.map((m) => ({
        id: m.user.id,
        name: m.user.name,
        email: m.user.email,
        orgRole: m.role,
        teams: m.user.teamMemberships.map((t) => ({ id: t.team.id, name: t.team.name, role: t.role })),
        assign: assignMode(actor, {
          userId: m.user.id,
          orgRole: m.role,
          teams: m.user.teamMemberships.map((t) => ({ teamId: t.teamId, role: t.role })),
        }),
      })),
    };
  }),
});
