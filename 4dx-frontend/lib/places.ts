import type { Findable } from "@/server/find";
import { useTaskUi } from "./app-state";
import { HOWTO, PROBLEMS, WORDS } from "./help/guide";
import { openFilm } from "./help/film";
import { roleOf } from "./help/lessons";
import { leave4dx, useInstall } from "./offline/ui";
import { seesTeam } from "./people";
import type { Me } from "./types";

/** A page, a setting or a button that search can take you to. */
export type Place = { name: string; about: string; icon: string; /** Other words people may type for it. */ also: string; go: string | (() => void) };

export function placesFor(me: Me): Place[] {
  const doesTasks = !me.isAdmin || me.teams.length > 0;
  const givesTasks = me.isOrgLeader || me.managesATeam;
  const everyone = me.isOrgLeader ? "all" : "team";
  const list: (Place | false)[] = [
    doesTasks && { name: "Tasks", about: "Your list", icon: "checklist", also: "home my tasks to do jobs start", go: "/dashboard" },
    doesTasks && { name: "New task", about: "Add a job", icon: "add", also: "create make give assign add task", go: () => useTaskUi.getState().openNewTask({}) },
    doesTasks && { name: "Finished tasks", about: "Tasks", icon: "task_alt", also: "done completed history", go: "/dashboard?show=done" },
    givesTasks && { name: me.isOrgLeader ? "Everyone's tasks" : "Team tasks", about: "Tasks", icon: "groups", also: "all tasks team company other people", go: `/dashboard?who=${everyone}` },
    givesTasks && { name: "Who is stuck", about: "Tasks", icon: "front_hand", also: "blocked help late trouble", go: `/dashboard?who=${everyone}&show=stuck` },
    givesTasks && { name: "Tasks I gave out", about: "Tasks", icon: "outbox", also: "given assigned sent delegated", go: "/dashboard?who=given" },
    { name: "Progress", about: "Are we winning?", icon: "trending_up", also: "scoreboard goals targets score numbers dashboard report this week", go: "/dashboard/scoreboard" },
    { name: "Last week", about: "Progress", icon: "history", also: "previous week scoreboard past progress", go: "/dashboard/scoreboard?week=last" },
    seesTeam(me) && { name: "Team", about: "Who you work with", icon: "groups", also: "my team teammates members past meetings notes", go: "/dashboard/team" },
    seesTeam(me) && { name: "Weekly meeting", about: "Team", icon: "event", also: "call join video link schedule start agenda", go: "/dashboard/meeting" },
    (me.isOrgLeader || me.leadsATeam) && { name: "Leadership meeting", about: "Team", icon: "event", also: "md leads weekly call", go: "/dashboard/meeting?scope=leadership" },
    { name: "People", about: "Everyone in the company", icon: "person", also: "users staff colleagues teammates directory contacts emails roles members", go: "/dashboard/people" },
    me.isAdmin && { name: "Admin: People", about: "Add people, change roles, set passwords", icon: "admin_panel_settings", also: "users accounts add person role reset password switch off remove staff", go: "/dashboard/admin" },
    me.isAdmin && { name: "Admin: Teams", about: "Make teams and choose who leads them", icon: "admin_panel_settings", also: "new team create lead deputy", go: "/dashboard/admin?tab=teams" },
    me.isAdmin && { name: "Admin: Organization", about: "Company name and time zone", icon: "admin_panel_settings", also: "timezone clock company settings", go: "/dashboard/admin?tab=org" },
    me.isAdmin && { name: "Admin: Connections", about: "Email, your CRM and other apps", icon: "link", also: "email mailbox outlook gmail google microsoft api key webhook integration", go: "/dashboard/admin?tab=connections" },
    { name: "Account settings", about: "Your name, email and role", icon: "settings", also: "profile preferences my account options", go: "/dashboard/settings" },
    { name: "Light or dark", about: "Account settings", icon: "settings", also: "theme dark mode light mode colours colors night appearance screen", go: "/dashboard/settings#theme" },
    { name: "Change password", about: "Account settings", icon: "key", also: "new password security sign in login", go: "/dashboard/settings#password" },
    { name: "How 4DX works", about: "The guide", icon: "menu_book", also: "help guide tutorial lessons practice learn support how to videos", go: "/dashboard/guide" },
    { name: "Watch the 3-minute video", about: "The guide", icon: "smart_display", also: "film intro what is 4dx tutorial explain", go: () => openFilm() },
    !useInstall.getState().installed && { name: "Get the app", about: "Put 4DX on your phone or computer", icon: "install_mobile", also: "install download phone desktop offline", go: () => useInstall.setState({ open: true }) },
    { name: "Sign out", about: "Leave 4DX on this device", icon: "logout", also: "log out logout exit leave", go: () => void leave4dx() },
  ];
  return list.filter((p): p is Place => Boolean(p));
}

export const placeWords = (p: Place): Findable => ({ text: [p.name], facts: [p.also, p.about] });

export type Answer = { q: string; a: string; also: string };

/** What the guide has an answer to. Your own role's come first. */
export function answersFor(me: Me): Answer[] {
  const mine = roleOf(me);
  const own = <T extends { for: string[] }>(list: T[]) => [...list].sort((a, b) => Number(b.for.includes(mine)) - Number(a.for.includes(mine)));
  return [
    ...own(HOWTO.flatMap((g) => g.items)).map((h) => ({ q: h.q, a: h.steps[0], also: [...h.steps, h.then ?? ""].join(" ") })),
    ...own(PROBLEMS).map((p) => ({ q: p.q, a: p.a, also: p.a })),
    ...WORDS.map(([w, means]) => ({ q: w, a: means, also: means })),
  ];
}
export const answerWords = (h: Answer): Findable => ({ text: [h.q], facts: [h.also] });
