"use client";

import { useState } from "react";
import Link from "next/link";
import { useMe } from "@/lib/app-state";
import { useHelpPage } from "@/lib/help/tour";
import type { Me } from "@/lib/types";
import { Card, Icon, PageHeader, PageLoading, SectionTitle, Segmented } from "@/lib/ui";

type Role = "member" | "deputy" | "lead" | "md" | "admin";

const ROLES: { value: Role; label: string }[] = [
  { value: "member", label: "Member" },
  { value: "deputy", label: "Deputy" },
  { value: "lead", label: "Team Lead" },
  { value: "md", label: "MD & Assistant" },
  { value: "admin", label: "Admin" },
];

function roleOf(me: Me): Role {
  if (me.isOrgLeader) return "md";
  if (me.leadsATeam) return "lead";
  if (me.managesATeam) return "deputy";
  if (me.isAdmin && me.teams.length === 0) return "admin";
  return "member";
}

const IDEA = [
  { icon: "flag", title: "Goal", body: "The one result you're chasing, with a number and a date.", example: "Sales: from 0 to 20 clients by 10 July." },
  { icon: "trending_up", title: "Lead measures", body: "The weekly actions that make the goal happen. You can't make a client sign, but you can do the demos.", example: "3 demos and 15 calls per person, every week." },
  { icon: "check_circle", title: "Tasks", body: "The actual work. Finishing a task that's linked to a lead measure adds to its number.", example: "Amaka finishes “Demo for Zenith”. Demos goes up by 1." },
  { icon: "leaderboard", title: "Scoreboard", body: "Shows whether you're winning. It fills itself in from finished tasks.", example: "Demos: 1 out of 9 this week, and slipping." },
  { icon: "groups", title: "Weekly meeting", body: "One short call. Look at the scoreboard, clear what's stuck, agree what each person does next.", example: "Amaka: “I'll do two demos by Thursday.”" },
];

const WEEK: Record<Role, { does: string; steps: [string, string][] }> = {
  member: {
    does: "You do the work, keep your tasks up to date, and hit your weekly numbers.",
    steps: [
      ["Every morning", "Open My Week. Start with anything overdue, then what's due this week."],
      ["When you finish something", "Click its circle. If it's linked to a lead measure, your number goes up by itself."],
      ["When you're stuck", "Open the task, choose Blocked, and pick the person who can help."],
      ["Before the meeting", "Check your numbers, and think of the one or two things you'll do next that will move them."],
      ["In the meeting", "Say what you'll do. Your lead adds it to your list."],
    ],
  },
  deputy: {
    does: "You help the Team Lead run the team, and you have your own tasks and weekly numbers.",
    steps: [
      ["Every morning", "Open My Week. Approve or decline tasks from other teams, then do your own."],
      ["During the week", "Open Tasks, then My team. Look at Blocked and help people get moving."],
      ["Giving out work", "Press New task. You can give tasks to anyone on your team except the Team Lead."],
      ["Before the meeting", "Update the goal's number on the Scoreboard if it has changed."],
      ["If the Lead is away", "You can start and run the meeting."],
    ],
  },
  lead: {
    does: "You own the team's goal. You choose the lead measures, give out the work and run the meeting.",
    steps: [
      ["At the start", "On the Scoreboard, set a goal that supports a company goal. Add one to three lead measures. On Team, set the meeting time."],
      ["Every morning", "Open My Week. Answer approvals and requests for help, then do your own tasks."],
      ["During the week", "Give out tasks linked to lead measures. Open Tasks, then Blocked, and clear what's stuck."],
      ["Before the meeting", "On the Scoreboard, press Update number so the goal is right."],
      ["The team meeting", "Open Meeting, press Start, share your screen and go down the three steps. End it and save the notes."],
      ["The leadership meeting", "Join the MD's call with the other leads."],
    ],
  },
  md: {
    does: "You set where the company is going and make sure every team is moving toward it.",
    steps: [
      ["At the start", "On the Scoreboard, set one to three company goals and add company lead measures. Team Leads can then set theirs."],
      ["Giving out work", "Press New task. You can give anyone a task straight away. For something a whole team should do, give it to the Team Lead, who breaks it down."],
      ["During the week", "Open the company Scoreboard to see which teams are behind. Click a team to see why."],
      ["When people ask for help", "Their requests are at the top of My Week."],
      ["The leadership meeting", "Open Meeting, press Start, and go down the three steps with your Team Leads."],
    ],
  },
  admin: {
    does: "You set up people, teams and roles. You don't set goals or hold tasks.",
    steps: [
      ["Setting up, first", "In Admin, add each person with a temporary password, and give it to them."],
      ["Second", "Choose the MD, and the MD Assistant if there is one, in the Role column."],
      ["Third", "In Teams, create each team, choose its Lead and Deputy, and add its members."],
      ["Fourth", "In Organization, check the timezone."],
      ["After that", "Add people who join, reset forgotten passwords, and change roles when people move."],
    ],
  },
};

const HOWTO: { q: string; for: Role[]; steps: string[]; href?: string }[] = [
  { q: "Finish a task", for: ["member", "deputy", "lead", "md"], steps: ["Open My Week.", "Click the circle beside the task. If you clicked by mistake, open the task under Tasks, Done, and choose another status."], href: "/dashboard?help=1" },
  { q: "Add a task for myself", for: ["member", "deputy", "lead", "md"], steps: ["On My Week, type it in the box above your tasks and press Enter.", "To add a deadline or link it to a lead measure, press More details."], href: "/dashboard?help=1" },
  { q: "Give someone a task", for: ["deputy", "lead", "md"], steps: ["Press New task.", "Write a clear title and instructions.", "Choose the person under Assign to.", "If it should count toward a weekly number, choose it under Counts toward.", "Press Assign task."], href: "/dashboard/tasks?help=1" },
  { q: "Say I'm stuck and get help", for: ["member", "deputy", "lead", "md"], steps: ["Open the task and choose Blocked.", "Pick who can help and say what you need. It can be anyone in the company.", "They reply in the comments. When you can carry on, set the task back to In progress."], href: "/dashboard/tasks?help=1" },
  { q: "Break a big task into smaller ones", for: ["member", "deputy", "lead", "md"], steps: ["Open a task that's assigned to you.", "Press Break down and add each smaller task.", "The big task finishes by itself when all the small ones are done."], href: "/dashboard/tasks?help=1" },
  { q: "Count work that was never a task", for: ["member", "deputy", "lead"], steps: ["Open My Week and find the lead measure.", "Press Log, enter how much, and save."], href: "/dashboard?help=1" },
  { q: "Approve or decline a task from another team", for: ["deputy", "lead"], steps: ["It's at the top of My Week, and under Tasks, Approvals.", "Press Approve, or press Decline and say why."], href: "/dashboard/tasks?view=approvals&help=1" },
  { q: "Set a goal and its lead measures", for: ["deputy", "lead", "md"], steps: ["Open the Scoreboard and set a goal.", "Under it, press Add and describe the weekly action and its target.", "Link tasks to it when you give them out."], href: "/dashboard/scoreboard?help=1" },
  { q: "Update the goal's number", for: ["deputy", "lead", "md"], steps: ["Open the Scoreboard.", "Press Update number on the goal and enter where you are now."], href: "/dashboard/scoreboard?help=1" },
  { q: "Run the weekly meeting", for: ["deputy", "lead", "md"], steps: ["Set the day, time and call link once, with Schedule.", "When people are on the call, press Start meeting and share your screen.", "Go through the three steps, adding tasks as people commit.", "Press End meeting, tick who came, and save."], href: "/dashboard/meeting?help=1" },
  { q: "Add someone to my team", for: ["deputy", "lead"], steps: ["Open Team.", "Pick the person and press Add. If they aren't listed, ask an Admin to create their account."], href: "/dashboard/team?help=1" },
  { q: "Add a new person to the company", for: ["admin"], steps: ["Open Admin and press Add person.", "Enter their name, email and a temporary password.", "Give them the email and password yourself."], href: "/dashboard/admin?help=1" },
  { q: "Create a team or change its Lead", for: ["admin"], steps: ["Open Admin, then Teams.", "Press New team, or Manage on an existing one."], href: "/dashboard/admin?tab=teams&help=1" },
  { q: "Change my password", for: ["member", "deputy", "lead", "md", "admin"], steps: ["Open Account settings, from the menu with your name.", "Enter your current password, then the new one twice."], href: "/dashboard/settings?help=1" },
];

const WHO: [string, string, string][] = [
  ["MD", "Anyone except Admins", "Straight away"],
  ["MD Assistant", "Anyone except the MD and Admins", "Straight away"],
  ["Team Lead", "Anyone on their own team", "Straight away"],
  ["Team Lead", "Members and deputies on other teams", "Once that person's Lead or Deputy approves"],
  ["Deputy", "Their own team, except the Team Lead", "Straight away"],
  ["Member", "Only themselves", "Straight away"],
];

const WORDS: [string, string][] = [
  ["Goal (WIG)", "Wildly Important Goal. The one result that matters most, written as from X to Y by a date. Up to three at once."],
  ["Lead measure", "A weekly action, with a target, that makes the goal happen. Resets every Monday."],
  ["Linked task", "A task that adds to a lead measure when it's finished."],
  ["Log", "Adding to a lead measure for work that wasn't a task."],
  ["Per person / whole team", "Whether everyone has their own target, or the team shares one. The Team Lead never has a personal target."],
  ["On pace, Slipping, Off pace", "Green, amber or red. Compares this week's number with where it should be by today."],
  ["On track, At risk, Behind", "The same idea for a goal, compared with where it should be by today to finish on time."],
  ["Black line on a bar", "Where you should be by today."],
  ["Awaiting approval", "A task from another team's lead that your Lead or Deputy hasn't agreed to yet."],
  ["Blocked", "Stuck. Usually waiting for someone's help."],
  ["Archive", "Put a team away without deleting its history."],
  ["4DX", "The 4 Disciplines of Execution: focus on the goal, act on lead measures, keep a scoreboard, and meet every week."],
];

export default function GuidePage() {
  useHelpPage("guide");
  const { data: me } = useMe();
  const [picked, setPicked] = useState<Role | null>(null);
  if (!me) return <PageLoading />;
  const mine = roleOf(me);
  const role = picked ?? mine;
  const week = WEEK[role];
  const pages = [
    { href: "/dashboard", icon: "today", label: "My Week", body: "What you need to do now.", show: mine !== "admin" },
    { href: "/dashboard/tasks", icon: "checklist", label: "Tasks", body: "Every task you can see.", show: mine !== "admin" },
    { href: "/dashboard/scoreboard", icon: "leaderboard", label: "Scoreboard", body: "Whether you're winning.", show: true },
    { href: "/dashboard/meeting", icon: "groups", label: "Meeting", body: "Run or join your weekly call.", show: mine !== "admin" },
    { href: "/dashboard/team", icon: "group", label: "Team", body: "Who's on your team.", show: me.teams.length > 0 },
    { href: "/dashboard/admin", icon: "admin_panel_settings", label: "Admin", body: "People, teams and roles.", show: me.isAdmin },
    { href: "/dashboard/settings", icon: "settings", label: "Account settings", body: "Your details and password.", show: true },
  ].filter((p) => p.show);

  return (
    <div className="max-w-4xl space-y-10">
      <PageHeader title="Guide" subtitle="How 4DX works, and how to do everything in it." />

      <section>
        <SectionTitle hint="Each part feeds the next. Most days you only touch tasks, and the rest fills itself in.">The idea</SectionTitle>
        <Card className="divide-y divide-zinc-100">
          {IDEA.map((s) => (
            <div key={s.title} className="flex gap-4 px-5 py-4">
              <Icon name={s.icon} className="mt-0.5 text-[22px] text-zinc-500" />
              <div className="grid flex-1 gap-x-6 gap-y-1 sm:grid-cols-2">
                <div>
                  <p className="text-sm font-semibold text-zinc-900">{s.title}</p>
                  <p className="text-sm text-zinc-600">{s.body}</p>
                </div>
                <p className="self-center text-[13px] text-zinc-500">{s.example}</p>
              </div>
            </div>
          ))}
        </Card>
      </section>

      <section data-tour="guide-week">
        <SectionTitle hint={`${role === mine ? "This is your role. " : ""}${week.does}`}>A normal week</SectionTitle>
        <Segmented value={role} onChange={setPicked} options={ROLES} className="mb-3" />
        <Card>
          <dl className="divide-y divide-zinc-100">
            {week.steps.map(([when, what]) => (
              <div key={when} className="grid gap-x-6 gap-y-0.5 px-5 py-3 sm:grid-cols-[12rem_1fr]">
                <dt className="text-sm font-medium text-zinc-900">{when}</dt>
                <dd className="text-sm text-zinc-600">{what}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </section>

      <section data-tour="guide-howto">
        <SectionTitle hint="Click a question to see the steps.">How do I…?</SectionTitle>
        <Card className="divide-y divide-zinc-100">
          {HOWTO.filter((h) => h.for.includes(role)).map((h) => (
            <details key={h.q} className="group px-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-medium text-zinc-900 [&::-webkit-details-marker]:hidden">
                {h.q}
                <Icon name="expand_more" className="text-[20px] text-zinc-400 group-open:rotate-180" />
              </summary>
              <div className="pb-4">
                <ol className="list-decimal space-y-1 pl-5 text-sm text-zinc-600">
                  {h.steps.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ol>
                {h.href && h.for.includes(mine) && (
                  <Link href={h.href} className="mt-2 inline-flex items-center gap-1 text-[13px] font-medium text-zinc-900 underline underline-offset-2">
                    Show me
                  </Link>
                )}
              </div>
            </details>
          ))}
        </Card>
      </section>

      <section>
        <SectionTitle hint="Opens the page and explains each part of it.">Walk me through a page</SectionTitle>
        <div className="grid gap-2 sm:grid-cols-2">
          {pages.map((p) => (
            <Link key={p.href} href={`${p.href}?help=1`} className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 hover:border-zinc-400">
              <Icon name={p.icon} className="text-[22px] text-zinc-500" />
              <span>
                <span className="block text-sm font-medium text-zinc-900">{p.label}</span>
                <span className="block text-[13px] text-zinc-500">{p.body}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section>
        <SectionTitle>Who can give tasks to whom</SectionTitle>
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-left text-sm">
            <thead className="text-xs text-zinc-500">
              <tr>
                <th className="px-5 py-2.5 font-medium">Who</th>
                <th className="px-3 py-2.5 font-medium">Can give tasks to</th>
                <th className="px-5 py-2.5 font-medium">When it reaches them</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 border-t border-zinc-100">
              {WHO.map(([a, b, c]) => (
                <tr key={a + b}>
                  <td className="px-5 py-2.5 font-medium text-zinc-900">{a}</td>
                  <td className="px-3 py-2.5 text-zinc-600">{b}</td>
                  <td className="px-5 py-2.5 text-zinc-600">{c}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </section>

      <section data-tour="guide-words">
        <SectionTitle>What the words mean</SectionTitle>
        <Card>
          <dl className="divide-y divide-zinc-100">
            {WORDS.map(([w, m]) => (
              <div key={w} className="grid gap-x-6 gap-y-0.5 px-5 py-3 sm:grid-cols-[12rem_1fr]">
                <dt className="text-sm font-medium text-zinc-900">{w}</dt>
                <dd className="text-sm text-zinc-600">{m}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </section>
    </div>
  );
}
