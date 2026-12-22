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
  { icon: "flag", title: "Goal", body: "The one result you're working toward. It moves only when you get a real result.", example: "Sign 20 new clients by July" },
  { icon: "speed", title: "Weekly targets", body: "What you do every week to get there.", example: "3 demos and 15 calls each" },
  { icon: "check_circle", title: "Tasks", body: "The work itself. Finishing one moves the weekly targets.", example: "Demo for MTN: done, +1 demo" },
  { icon: "groups", title: "Weekly meeting", body: "A short call: how are we doing, who's stuck, what's next.", example: "Mondays at 10:00" },
];

const DOES: Record<Role, string> = {
  member: "Open Tasks each morning. Tick things off as you finish them. If you're stuck, say so and pick who can help.",
  deputy: "Do your own tasks, and help run the team: give out work, approve tasks from other teams, and run the meeting if the Lead is away.",
  lead: "Set the team's goal and weekly targets, give out the work, help whoever is stuck, and run the weekly meeting.",
  md: "Set one to three company goals, give your leads work, and check Progress to see which team needs you.",
  admin: "Add people, choose the MD, create teams and pick who leads them. You don't set goals or hold tasks.",
};

const HOWTO: { q: string; for: Role[]; steps: string[]; href: string }[] = [
  { q: "Finish a task", for: ["member", "deputy", "lead", "md"], steps: ["Open Tasks.", "Click the circle beside it. If that was a mistake, find it under Done and click the circle again."], href: "/dashboard?help=1" },
  { q: "Say I'm stuck", for: ["member", "deputy", "lead", "md"], steps: ["Click the task's name.", "Press “I'm stuck”, pick who can help and say what you need.", "When you can carry on, press “I'm moving again”."], href: "/dashboard?help=1" },
  { q: "Give someone a task", for: ["deputy", "lead", "md"], steps: ["Press New task.", "Say what, who and by when.", "To make it move a weekly target, press “Count toward a target or goal”."], href: "/dashboard?new=1" },
  { q: "See who's stuck", for: ["deputy", "lead", "md"], steps: ["Open Tasks and choose My team or Everyone.", "Press Stuck."], href: "/dashboard/tasks?view=blocked" },
  { q: "Follow up on tasks I gave out", for: ["deputy", "lead", "md"], steps: ["Open Tasks and choose “I gave out”."], href: "/dashboard?who=given" },
  { q: "Break up a big task", for: ["member", "deputy", "lead", "md"], steps: ["Click a task that's yours.", "Press “Break into smaller tasks”. The big one finishes by itself when they're all done."], href: "/dashboard?help=1" },
  { q: "Count work that wasn't a task", for: ["member", "deputy", "lead"], steps: ["Open Tasks.", "Press + beside the weekly target and enter how many."], href: "/dashboard?help=1" },
  { q: "Record a result, like a new client", for: ["member", "deputy", "lead", "md"], steps: ["If there's a task for it, open it and press “We got it”.", "If there isn't, open Progress and press Add on the goal.", "The goal moves right away. Your Team Lead is asked if that's right, then the MD is asked about the company goal."], href: "/dashboard/scoreboard" },
  { q: "Confirm a number", for: ["deputy", "lead", "md"], steps: ["When a goal moves, it shows under “Waiting for you” with what moved it.", "Press Yes if it's right.", "If it isn't, press No. Send back the result that isn't true, or type the right number."], href: "/dashboard" },
  { q: "Track something that takes months", for: ["member", "deputy", "lead", "md"], steps: ["Make one task for the result, such as “Sign Zenith Bank”, and count it toward the goal. Leave it open.", "Press “Break into smaller tasks” for each step, like a demo or a proposal. Those can count toward weekly targets.", "When the client decides, press “We got it” or “It didn't happen”."], href: "/dashboard" },
  { q: "Set a goal and weekly targets", for: ["deputy", "lead", "md"], steps: ["Open Progress and set a goal. You can have up to three.", "Press “Add weekly target” under it."], href: "/dashboard/scoreboard?help=1" },
  { q: "Edit, correct or close a goal", for: ["deputy", "lead", "md"], steps: ["Open Progress.", "Press the three dots on the goal. “Edit goal” is also where you choose how its number moves."], href: "/dashboard/scoreboard?help=1" },
  { q: "Run the weekly meeting", for: ["deputy", "lead", "md"], steps: ["Open Team and choose a time and call link. You only do this once.", "On the day, press Open meeting, then Start meeting, and share your screen.", "Go through the three questions, then press End meeting."], href: "/dashboard/team?help=1" },
  { q: "Bring someone into a meeting", for: ["deputy", "lead", "md"], steps: ["Open Team and press “Add someone to the next meeting”, or do it during the meeting.", "Pick the person. They're told, and get a Join call button for that meeting only.", "To give them a task, go to “What will we each do?”."], href: "/dashboard/team" },
  { q: "Add someone to my team", for: ["deputy", "lead"], steps: ["Open Team.", "Pick the person and press Add."], href: "/dashboard/team?help=1" },
  { q: "Add a new person", for: ["admin"], steps: ["Open Admin and press Add person.", "Give them the email and temporary password yourself."], href: "/dashboard/admin?help=1" },
  { q: "Create a team or change its Lead", for: ["admin"], steps: ["Open Admin, then Teams."], href: "/dashboard/admin?tab=teams&help=1" },
  { q: "Change my password", for: ["member", "deputy", "lead", "md", "admin"], steps: ["Click your name, then Account settings."], href: "/dashboard/settings?help=1" },
];

const WHO: [string, string][] = [
  ["MD", "Anyone except Admins"],
  ["MD Assistant", "Anyone except the MD and Admins"],
  ["Team Lead", "Their own team. Also members and deputies on other teams, once that team's Lead or Deputy approves"],
  ["Deputy", "Their own team, except the Team Lead"],
  ["Member", "Themselves"],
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
        <p className="mt-3 text-sm text-zinc-600">You mostly just do your tasks. Finished tasks fill the weekly targets. A result, like a signed client, moves the goal, and then someone is asked to confirm the number.</p>
      </section>

      <section data-tour="guide-week">
        <SectionTitle>What you do</SectionTitle>
        <Segmented value={role} onChange={setPicked} options={ROLES} className="mb-3" />
        <p className="text-sm leading-relaxed text-zinc-700">{DOES[role]}</p>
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
