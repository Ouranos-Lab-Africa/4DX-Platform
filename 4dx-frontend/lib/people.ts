import { dateWords, findIn, type Findable } from "@/server/find";
import { ORG_ROLE_LABEL, TEAM_ROLE_LABEL } from "./format";

/** The parts of a person every list of people has. Admin's list also has the last three. */
export type AnyPerson = {
  id: string;
  name: string;
  email: string;
  orgRole: string;
  teams: { name: string; role: string }[];
  openTasks?: number;
  createdAt?: Date | string;
  deactivatedAt?: Date | string | null;
};

export type PeopleSort = "name" | "email" | "role" | "team" | "tasks" | "added";
export type SortState = { by: PeopleSort; down: boolean };

const top = (p: AnyPerson) => p.teams.find((t) => t.role === "LEAD") ?? p.teams.find((t) => t.role === "DEPUTY") ?? p.teams[0];

/** "MD", "Team Lead", "Member": the one that says most about them. */
export const roleLabel = (p: AnyPerson) => (p.orgRole !== "MEMBER" ? ORG_ROLE_LABEL[p.orgRole] : TEAM_ROLE_LABEL[top(p)?.role ?? "MEMBER"]);

const ORDER = ["MD", "MD Assistant", "Admin", "Team Lead", "Deputy", "Member"];
const aboveTeams = (p: AnyPerson) => p.orgRole === "MD" || p.orgRole === "MD_ASSISTANT";

/** Everything about a person that can be typed into a search box. */
export function personWords(p: AnyPerson): Findable {
  const n = p.openTasks;
  return {
    text: [p.name, p.email, ...p.teams.map((t) => t.name)],
    facts: [
      ORG_ROLE_LABEL[p.orgRole],
      ...p.teams.flatMap((t) => [TEAM_ROLE_LABEL[t.role], `${t.name} ${TEAM_ROLE_LABEL[t.role]}`]),
      aboveTeams(p) ? "Above teams" : p.teams.length === 0 ? "No team" : null,
      ...(n === undefined ? [] : n === 0 ? ["No tasks", "0 tasks"] : [`${n} ${n === 1 ? "task" : "tasks"}`, `${n} unfinished ${n === 1 ? "task" : "tasks"}`]),
      ...dateWords(p.createdAt),
      ...(p.deactivatedAt ? ["Switched off", "Off", ...dateWords(p.deactivatedAt)] : []),
    ],
  };
}

export function sortPeople<T extends AnyPerson>(list: T[], { by, down }: SortState): T[] {
  const name = (a: T, b: T) => a.name.localeCompare(b.name);
  const compare: Record<PeopleSort, (a: T, b: T) => number> = {
    name,
    email: (a, b) => a.email.localeCompare(b.email),
    role: (a, b) => ORDER.indexOf(roleLabel(a)) - ORDER.indexOf(roleLabel(b)),
    team: (a, b) => (top(a)?.name ?? "").localeCompare(top(b)?.name ?? ""),
    tasks: (a, b) => (a.openTasks ?? 0) - (b.openTasks ?? 0),
    added: (a, b) => new Date(a.createdAt ?? 0).getTime() - new Date(b.createdAt ?? 0).getTime(),
  };
  return [...list].sort((a, b) => {
    // Nobody's team comes last, whichever way it's sorted.
    if (by === "team" && !top(a) !== !top(b)) return top(a) ? -1 : 1;
    return compare[by](a, b) * (down ? -1 : 1) || name(a, b);
  });
}

export const findPeople = <T extends AnyPerson>(list: T[], q: string) => (q.trim() ? findIn(list, q, personWords).map((h) => h.item) : list);

/** Who has a Team page. People sits inside it; anyone else finds People in the menu. */
export const seesTeam = (me: { teams: unknown[]; isOrgLeader: boolean }) => me.teams.length > 0 || me.isOrgLeader;
