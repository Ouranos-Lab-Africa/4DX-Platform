/**
 * Assignment rules from docs/PRODUCT_SPEC.md §2.   Run: npm test
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { assignMode, type Actor, type Profile } from "../server/access";

function actor(orgRole: Actor["orgRole"], teams: Actor["teams"] = [], userId = "me"): Actor {
  const leadTeamIds = teams.filter((t) => t.role === "LEAD").map((t) => t.teamId);
  const deputyTeamIds = teams.filter((t) => t.role === "DEPUTY").map((t) => t.teamId);
  return {
    userId, name: "Me", email: "me@x", orgId: "o", orgSlug: "o", orgName: "O", timeZone: "UTC",
    orgRole, teams, leadTeamIds, deputyTeamIds, managedTeamIds: [...leadTeamIds, ...deputyTeamIds],
  };
}
const person = (userId: string, orgRole: Profile["orgRole"], teams: Profile["teams"] = []): Profile => ({ userId, orgRole, teams });

const memberA = person("ma", "MEMBER", [{ teamId: "A", role: "MEMBER" }]);
const memberB = person("mb", "MEMBER", [{ teamId: "B", role: "MEMBER" }]);
const deputyA = person("da", "MEMBER", [{ teamId: "A", role: "DEPUTY" }]);
const deputyB = person("db", "MEMBER", [{ teamId: "B", role: "DEPUTY" }]);
const leadA = person("la", "MEMBER", [{ teamId: "A", role: "LEAD" }]);
const leadB = person("lb", "MEMBER", [{ teamId: "B", role: "LEAD" }]);
const md = person("md", "MD");
const assistant = person("as", "MD_ASSISTANT");
const admin = person("ad", "ADMIN");
const noTeam = person("nt", "MEMBER");

test("anyone can create a task for themselves", () => {
  for (const a of [actor("MEMBER"), actor("MD"), actor("MD_ASSISTANT")]) {
    assert.equal(assignMode(a, person("me", a.orgRole)), "SELF");
  }
});

test("MD assigns to anyone except admins, with no approval", () => {
  const a = actor("MD");
  for (const t of [memberA, memberB, deputyA, leadA, leadB, assistant, noTeam]) assert.equal(assignMode(a, t), "DIRECT");
  assert.equal(assignMode(a, admin), null);
});

test("MD Assistant assigns to anyone except admins and the MD", () => {
  const a = actor("MD_ASSISTANT");
  for (const t of [memberA, leadB, deputyB]) assert.equal(assignMode(a, t), "DIRECT");
  assert.equal(assignMode(a, md), null);
  assert.equal(assignMode(a, admin), null);
});

test("Team Lead: own team directly, other teams need approval, never leads/MD/admins", () => {
  const a = actor("MEMBER", [{ teamId: "A", role: "LEAD" }], "la");
  assert.equal(assignMode(a, memberA), "DIRECT");
  assert.equal(assignMode(a, deputyA), "DIRECT");
  assert.equal(assignMode(a, memberB), "APPROVAL");
  assert.equal(assignMode(a, deputyB), "APPROVAL");
  assert.equal(assignMode(a, leadB), null);
  assert.equal(assignMode(a, md), null);
  assert.equal(assignMode(a, assistant), null);
  assert.equal(assignMode(a, admin), null);
  assert.equal(assignMode(a, noTeam), null);
});

test("Deputy: own team except the lead; nobody outside", () => {
  const a = actor("MEMBER", [{ teamId: "A", role: "DEPUTY" }], "da");
  assert.equal(assignMode(a, memberA), "DIRECT");
  assert.equal(assignMode(a, leadA), null);
  assert.equal(assignMode(a, memberB), null);
  assert.equal(assignMode(a, md), null);
});

test("Member: only themselves", () => {
  const a = actor("MEMBER", [{ teamId: "A", role: "MEMBER" }], "ma");
  for (const t of [deputyA, leadA, memberB, md]) assert.equal(assignMode(a, t), null);
  assert.equal(assignMode(a, person("other-member", "MEMBER", [{ teamId: "A", role: "MEMBER" }])), null);
});

test("someone on two teams: direct if they share a team with the lead", () => {
  const a = actor("MEMBER", [{ teamId: "A", role: "LEAD" }], "la");
  const both = person("x", "MEMBER", [{ teamId: "A", role: "MEMBER" }, { teamId: "B", role: "MEMBER" }]);
  assert.equal(assignMode(a, both), "DIRECT");
});

test("a lead of one team is never assignable by another lead, even if a member elsewhere", () => {
  const a = actor("MEMBER", [{ teamId: "A", role: "LEAD" }], "la");
  const leadAndMember = person("y", "MEMBER", [{ teamId: "A", role: "MEMBER" }, { teamId: "B", role: "LEAD" }]);
  assert.equal(assignMode(a, leadAndMember), null);
});
