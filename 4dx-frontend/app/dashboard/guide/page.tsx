"use client";

import { useState } from "react";
import Link from "next/link";
import { useMe } from "@/lib/app-state";
import { openIntro } from "@/lib/help/intro";
import { useHelpPage } from "@/lib/help/tour";
import { InstallSteps } from "@/lib/offline/ui";
import type { Me } from "@/lib/types";
import { Button, Card, Icon, PageHeader, PageLoading, SectionTitle, Segmented } from "@/lib/ui";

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
  { icon: "flag", title: "Goal", body: "The big thing you want. It has a number.", example: "Get 20 new customers by July" },
  { icon: "speed", title: "Weekly target", body: "What you do every week to get there.", example: "Call 15 people" },
  { icon: "check_circle", title: "Task", body: "One job. When it's done, the weekly target goes up.", example: "Call Mrs Ade" },
  { icon: "groups", title: "Weekly meeting", body: "A short call to see how it's going.", example: "Every Monday at 10:00" },
];

const DOES: Record<Role, string[]> = {
  member: ["Open Tasks every morning.", "Do the one at the top first.", "Press the circle when it's done.", "If you can't go on, say you're stuck and pick someone to help."],
  deputy: ["Do your own tasks.", "Help the Team Lead give out work.", "Answer when 4DX asks if a number is right.", "Run the meeting when the Team Lead is away."],
  lead: ["Set the team's goal and weekly targets.", "Give people tasks.", "Help whoever is stuck.", "Answer when 4DX asks if a number is right.", "Run the weekly meeting."],
  md: ["Set the company goal. One is enough. Three is the most.", "Give your Team Leads work.", "Look at Progress to see which team needs you.", "Answer when 4DX asks if a number is right."],
  admin: ["Add people.", "Choose who is the MD.", "Make teams and choose who leads them.", "Switch off the account of anyone who leaves."],
};

const HOWTO: { q: string; for: Role[]; steps: string[]; href: string }[] = [
  { q: "Finish a task", for: ["member", "deputy", "lead", "md"], steps: ["Open Tasks.", "Press the circle next to the task.", "Pressed it by mistake? Press Done at the top of the list, then press the circle again."], href: "/dashboard?help=1" },
  { q: "Say I'm stuck", for: ["member", "deputy", "lead", "md"], steps: ["Press the task's name.", "Press “I'm stuck”.", "Pick who can help. Say what you need.", "When you can go on, press “I'm moving again”."], href: "/dashboard?help=1" },
  { q: "Find a task", for: ["member", "deputy", "lead", "md"], steps: ["Press Search at the top.", "Type a word from the task, or a person's name.", "Finished tasks show up too."], href: "/dashboard" },
  { q: "Give someone a task", for: ["deputy", "lead", "md"], steps: ["Press New task.", "Say what to do, who will do it, and by when."], href: "/dashboard?new=1" },
  { q: "See who is late or stuck", for: ["deputy", "lead", "md"], steps: ["Open Tasks.", "Look for the red number at the top. Press it.", "Late and stuck tasks are red."], href: "/dashboard/tasks?view=blocked" },
  { q: "Check on tasks I gave out", for: ["deputy", "lead", "md"], steps: ["Open Tasks.", "Press “I gave out”."], href: "/dashboard?who=given" },
  { q: "Bring back a task I deleted", for: ["member", "deputy", "lead", "md"], steps: ["Press Undo right after you delete it. It's at the bottom of the screen for a few seconds."], href: "/dashboard" },
  { q: "Break a big task into small ones", for: ["member", "deputy", "lead", "md"], steps: ["Press one of your own tasks.", "Press “Break into smaller tasks”.", "When all the small ones are done, the big one is done too."], href: "/dashboard?help=1" },
  { q: "Count work that wasn't on my list", for: ["member", "deputy", "lead"], steps: ["Open Tasks.", "Press + next to the weekly target.", "Type how many you did."], href: "/dashboard?help=1" },
  { q: "Say we got a new customer", for: ["member", "deputy", "lead", "md"], steps: ["Is there a task for it? Open it and press “We got it”.", "No task? Open Progress and press Add on the goal.", "The number goes up. Then someone is asked if it's right."], href: "/dashboard/scoreboard" },
  { q: "Answer “Is that right?”", for: ["deputy", "lead", "md"], steps: ["A number went up. 4DX wants a person to check it.", "Is it true? Press Yes.", "Is it wrong? Press No. Then send back what isn't true, or type the right number."], href: "/dashboard" },
  { q: "Follow something that takes months", for: ["member", "deputy", "lead", "md"], steps: ["Make one task for the big result, like “Get Zenith Bank as a customer”. Press “Count toward a target or goal” and pick the goal.", "Break it into smaller tasks, like a call, a visit and a price.", "Leave the big one open. When you know the answer, press “We got it” or “It didn't happen”."], href: "/dashboard" },
  { q: "Set a goal", for: ["deputy", "lead", "md"], steps: ["Open Progress and press the button to set a goal.", "Then press “Add weekly target” under it."], href: "/dashboard/scoreboard?help=1" },
  { q: "Change or close a goal", for: ["deputy", "lead", "md"], steps: ["Open Progress.", "Press the three dots on the goal."], href: "/dashboard/scoreboard?help=1" },
  { q: "Run the weekly meeting", for: ["deputy", "lead", "md"], steps: ["The first time, open Team and pick a day, a time and a call link.", "On the day, press “Open meeting”, then “Start meeting”.", "Go through the three questions.", "Press “End meeting”."], href: "/dashboard/team?help=1" },
  { q: "Bring someone into a meeting", for: ["deputy", "lead", "md"], steps: ["Open Team.", "Press “Add someone to the next meeting” and pick the person.", "They get a message. It's only for that one meeting."], href: "/dashboard/team" },
  { q: "Add someone to my team", for: ["deputy", "lead"], steps: ["Open Team.", "Pick a name and press Add."], href: "/dashboard/team?help=1" },
  { q: "Add a new person", for: ["admin"], steps: ["Open Admin and press “Add person”.", "Tell them their email and first password yourself."], href: "/dashboard/admin?help=1" },
  { q: "Remove someone who left", for: ["admin"], steps: ["Open Admin.", "Press the three dots by their name, then “Switch account off”.", "Pick who takes over their tasks."], href: "/dashboard/admin" },
  { q: "Make a team or change who leads it", for: ["admin"], steps: ["Open Admin.", "Press Teams."], href: "/dashboard/admin?tab=teams&help=1" },
  { q: "Change my password", for: ["member", "deputy", "lead", "md", "admin"], steps: ["Press your name.", "Press “Account settings”."], href: "/dashboard/settings?help=1" },
];

const WHO: [string, string][] = [
  ["MD", "Anyone, but not Admins"],
  ["MD Assistant", "Anyone, but not the MD or Admins"],
  ["Team Lead", "Anyone in their team. People in other teams too, if that team's Lead or Deputy says yes"],
  ["Deputy", "Anyone in their team, but not the Team Lead"],
  ["Member", "Only themselves"],
];

export default function GuidePage() {
  useHelpPage("guide");
  const { data: me } = useMe();
  const [picked, setPicked] = useState<Role | null>(null);
  if (!me) return <PageLoading />;
  const mine = roleOf(me);
  const role = picked ?? mine;

  return (
    <div className="max-w-3xl space-y-10">
      <PageHeader title="How 4DX works" />

      <section data-tour="guide-idea">
        <Card className="divide-y divide-zinc-100">
          {IDEA.map((s) => (
            <div key={s.title} className="flex gap-4 px-5 py-4">
              <Icon name={s.icon} className="mt-0.5 text-[22px] text-zinc-500" />
              <div className="grid flex-1 gap-x-6 gap-y-1 sm:grid-cols-[1.4fr_1fr]">
                <div>
                  <p className="text-sm font-semibold text-zinc-900">{s.title}</p>
                  <p className="text-sm text-zinc-600">{s.body}</p>
                </div>
                <p className="self-center text-[13px] text-zinc-500">{s.example}</p>
              </div>
            </div>
          ))}
        </Card>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <p className="min-w-56 flex-1 text-sm text-zinc-600">So you just do your tasks. The app does the counting. Do that every week, and you reach the goal.</p>
          <Button size="sm" variant="primary" icon="play_arrow" onClick={openIntro}>
            See it as a story
          </Button>
        </div>
      </section>

      <section data-tour="guide-week">
        <SectionTitle>What you do</SectionTitle>
        <Segmented value={role} onChange={setPicked} options={ROLES} className="mb-3" />
        <ol className="list-decimal space-y-1 pl-5 text-sm leading-relaxed text-zinc-700">
          {DOES[role].map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ol>
      </section>

      <section data-tour="guide-howto">
        <SectionTitle>How do I…?</SectionTitle>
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
                {h.for.includes(mine) && (
                  <Link href={h.href} className="mt-2 inline-block text-[13px] font-medium text-zinc-900 underline underline-offset-2">
                    Show me
                  </Link>
                )}
              </div>
            </details>
          ))}
        </Card>
      </section>

      <section id="app">
        <SectionTitle>Put 4DX on your phone or computer</SectionTitle>
        <Card className="space-y-3 p-5">
          <p className="text-sm text-zinc-700">It gets its own icon, like any other app. It also works with no internet. What you do is kept on your device. It's sent when you're back online.</p>
          <InstallSteps />
        </Card>
      </section>

      <section>
        <SectionTitle>Who can give tasks to whom</SectionTitle>
        <Card>
          <dl className="divide-y divide-zinc-100">
            {WHO.map(([a, b]) => (
              <div key={a} className="grid gap-x-6 gap-y-0.5 px-5 py-3 sm:grid-cols-[9rem_1fr]">
                <dt className="text-sm font-medium text-zinc-900">{a}</dt>
                <dd className="text-sm text-zinc-600">{b}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </section>
    </div>
  );
}
