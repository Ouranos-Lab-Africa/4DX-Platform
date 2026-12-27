/**
 * A made-up company to look at 4DX with: an MD, an MD Assistant and five teams of ten, with
 * eight weeks of work behind them. It goes into the company that's already there, beside
 * whatever is real, and comes out again without a trace.
 *
 *   npm run demo-data -- add | remove | refresh
 *
 * On the live site: set DEMO_DATA to one of those words on Render and deploy. Take it out after.
 *
 * Everything it makes has an id that starts with "demo-". The people can't sign in until an
 * Admin gives them a password, or DEMO_PASSWORD is set. Their addresses can't get email.
 * The people, clients and numbers are invented.
 */
import "dotenv/config";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import type { Prisma, TaskRepeat } from "../src/generated/prisma/client";
import { db } from "../server/db";
import { safeTimeZone, weekRange, localParts, zonedTime } from "../server/time";

const DAY = 86400000;
const HOUR = 3600000;
const WEEKS = 8;
const EMAIL_AT = "team.ouranos.com.ng";
const demo = { startsWith: "demo-" };

// ─── Who and what ───────────────────────────────────────────────────────────

const MD = "Olumide Akinbode";
const ASSISTANT = "Hauwa Idris";

const CLIENTS = ["Lagoon Crest Bank", "Kestrel Oilfield Services", "Meridian Bay Hospitals", "Palmgrove Assurance", "Sahel Bridge Telecoms", "Crestview Polytechnic", "Riverton Bottlers", "Northgate Haulage", "Bluepeak Energy", "Oakfield Schools", "Savannah Foods", "Heights & Harbour Hotels", "Delta Crown Shipping", "Harmattan Air Cargo", "Emerald Homes Mortgage", "Goldridge Cement", "Tidewater Terminals", "Summit Pensions", "Brightwell Pharmacy", "Ironwood Steel"];

type Measure = { key: string; name: string; unit: string; target: number; each?: true; say: string[]; upTo: number; feeds?: "talks" | "steps" };
type TeamPlan = {
  key: string; name: string; about: string; time: string; people: string[];
  goal: { title: string; about: string; from: number; to: number; now: number; unit: string; parent: "clients" | "projects" | "uptime"; byTasks?: true };
  second?: { title: string; about: string; from: number; to: number; now: number; unit: string; parent: "clients" };
  measures: Measure[];
  /** Results that already moved the goal, and ones still being worked on. */
  won?: string[]; working?: string[];
  jobs: [title: string, about: string][];
  routine: [title: string, repeat: TaskRepeat][];
};

const TEAMS: TeamPlan[] = [
  {
    key: "sales", name: "Enterprise Sales", about: "Finds and signs new business clients.", time: "09:00",
    people: ["Adaeze Nwachukwu", "Babatunde Ogunleye", "Chiamaka Eze", "Farouk Danladi", "Ifeoluwa Adebayo", "Kelechi Obiora", "Maryam Yusuf", "Oluwaseun Akinwale", "Precious Udoh", "Tobenna Ikeji"],
    goal: { title: "Sign 24 new enterprise clients", about: "A client counts when the contract is signed, not when they say yes.", from: 0, to: 24, now: 0, unit: "clients", parent: "clients", byTasks: true },
    second: { title: "Grow yearly contracts from ₦420m to ₦650m", about: "Finance sends the number every Friday.", from: 420, to: 650, now: 512, unit: "₦m", parent: "clients" },
    measures: [
      { key: "meet", name: "First meetings with decision makers", unit: "meetings", target: 3, each: true, upTo: 1, feeds: "talks", say: ["Meet the Head of IT at {c}", "First meeting with {c}", "Sit down with the CFO of {c}", "Intro meeting: {c}"] },
      { key: "prop", name: "Proposals sent", unit: "proposals", target: 12, upTo: 1, say: ["Send the network proposal to {c}", "Send the security proposal to {c}", "Send the cloud backup offer to {c}", "Send new pricing to {c}"] },
    ],
    won: ["Riverton Bottlers", "Oakfield Schools", "Palmgrove Assurance", "Northgate Haulage", "Brightwell Pharmacy", "Summit Pensions", "Emerald Homes Mortgage", "Savannah Foods", "Crestview Polytechnic"],
    working: ["Lagoon Crest Bank", "Kestrel Oilfield Services", "Goldridge Cement"],
    jobs: [["Get the signed NDA back from Lagoon Crest Bank", "Legal at the bank has it. Ask for Mrs Salami."], ["Clean up the deal list for January", "Close anything nobody has touched in 60 days."], ["Agree payment terms with Goldridge Cement", "They want 60 days. We can do 45."], ["Book a site walk at Kestrel's Port Harcourt yard", "Pre-Sales needs two hours there."], ["Prepare the Q1 pricing sheet", "Use the new Fortinet and Dell prices."], ["Reply to the Tidewater Terminals tender questions", "All 14 questions. They close on Friday."], ["Find out who signs at Harmattan Air Cargo", "Their old Head of IT has left."]],
    routine: [["Update your deals in the CRM", "WEEK"], ["Send the sales forecast to the MD", "WEEK"]],
  },
  {
    key: "presales", name: "Pre-Sales & Solutions", about: "Designs the solution and shows the client it works.", time: "10:00",
    people: ["Emeka Okwuosa", "Zainab Abubakar", "Ayodeji Ogunbiyi", "Blessing Etim", "Chinedu Anozie", "Fatima Garba", "Ibukunoluwa Sanni", "Nnamdi Okereke", "Temitope Alabi", "Uche Madu"],
    goal: { title: "Win 50% of the deals we design for", about: "It was 32% last quarter. Counted from deals closed this quarter.", from: 32, to: 50, now: 37, unit: "%", parent: "clients" },
    measures: [
      { key: "demo", name: "Demos and trial runs", unit: "demos", target: 2, each: true, upTo: 1, feeds: "talks", say: ["Firewall demo for {c}", "Show {c} the backup restore", "Trial run: Wi-Fi at {c}", "Cloud demo for {c}"] },
      { key: "survey", name: "Site surveys done", unit: "surveys", target: 8, upTo: 1, say: ["Site survey at {c}", "Check the server room at {c}", "Map the cabling at {c}"] },
    ],
    jobs: [["Draw the network design for Lagoon Crest Bank", "Head office and 12 branches. Two links for each branch."], ["Size the storage for Meridian Bay Hospitals", "Scans grow by about 4 TB a month."], ["Write the technical answers for the Tidewater tender", "Sections 3 to 7. Sales has the rest."], ["Get the bill of materials checked by Dell", "Ask for the partner price too."], ["Build the demo lab for the new switches", "Rack 4 is free."], ["Compare three backup tools for Summit Pensions", "One page. Cost, speed, and what breaks."]],
    routine: [["Check the demo lab still works", "WEEK"], ["Renew trial licences", "MONTH"]],
  },
  {
    key: "projects", name: "Projects & Delivery", about: "Installs what we sold, on time.", time: "08:30",
    people: ["Ngozi Ezeudu", "Suleiman Lawan", "Adewale Bankole", "Amarachi Iwu", "Daniel Effiong", "Gbenga Olaniyan", "Joy Osagie", "Musa Kabir", "Obinna Chukwuma", "Rukayat Salako"],
    goal: { title: "Hand over 30 projects on time", about: "A project counts when the client signs the handover paper by the agreed day.", from: 0, to: 30, now: 0, unit: "projects", parent: "projects", byTasks: true },
    measures: [
      { key: "step", name: "Installation steps finished", unit: "steps", target: 3, each: true, upTo: 2, feeds: "steps", say: ["Rack and power the servers at {c}", "Pull the cables at {c}", "Set up the switches at {c}", "Move users across at {c}", "Test the links at {c}"] },
      { key: "sign", name: "Sign-offs from clients", unit: "sign-offs", target: 6, upTo: 1, say: ["Get stage sign-off from {c}", "Walk {c} through the finished work"] },
    ],
    won: ["Riverton Bottlers", "Oakfield Schools", "Brightwell Pharmacy", "Northgate Haulage", "Savannah Foods", "Bluepeak Energy", "Ironwood Steel"],
    working: ["Palmgrove Assurance", "Summit Pensions", "Crestview Polytechnic", "Emerald Homes Mortgage"],
    jobs: [["Clear the switches at the port", "36 boxes. The agent needs the Form M number."], ["Agree a weekend for the Palmgrove move", "They can only be down from Saturday 6 pm."], ["Hire two cable technicians for Abeokuta", "Three days of work."], ["Fix the wrong labels in rack 2 at Summit Pensions", "The drawing is right. The labels aren't."], ["Write the handover pack for Crestview Polytechnic", "Passwords go in the sealed envelope, not in the pack."], ["Order the missing fibre patch cords", "20 pieces, 3 metres."]],
    routine: [["Send the project status to clients", "WEEK"], ["Check tools and vans", "WEEK"]],
  },
  {
    key: "support", name: "Support & Managed Services", about: "Keeps every client up and running.", time: "11:00",
    people: ["Halima Shuaibu", "Victor Onuoha", "Abiola Fagbemi", "Chinwe Agu", "Esther Bassey", "Ibrahim Tanko", "Kudirat Ajayi", "Lekan Oyewole", "Patrick Ekanem", "Somtochukwu Ibe"],
    goal: { title: "Cut fix time from 9 hours to 4", about: "From the client's first call to working again. Average for the month.", from: 9, to: 4, now: 6.4, unit: "hours", parent: "uptime" },
    measures: [
      { key: "same", name: "Tickets closed the same day", unit: "tickets", target: 10, each: true, upTo: 4, say: ["Close today's tickets for {c}", "Clear the VPN tickets at {c}", "Fix the email tickets at {c}", "Sort out the printer and Wi-Fi tickets at {c}"] },
      { key: "check", name: "Health checks on client sites", unit: "checks", target: 14, upTo: 2, say: ["Health check: {c}", "Check backups and disks at {c}"] },
    ],
    jobs: [["Find out why the Ikeja link drops at noon", "It has happened four times. Look at the power first."], ["Update the firewalls at Delta Crown Shipping", "Do it after 8 pm. Take a backup first."], ["Write the 'first ten minutes' guide for night shift", "One page. What to check, and who to call."], ["Replace the failed disk at Meridian Bay Hospitals", "The new one is in the store. Bay 6."], ["Move old tickets out of the queue", "Anything the client said is fine now."], ["Train two people on the new monitoring screen", "Esther and Patrick first."]],
    routine: [["Check last night's backups", "WORKDAY"], ["Send clients their monthly report", "MONTH"]],
  },
  {
    key: "partners", name: "Marketing & Partnerships", about: "Brings in leads, with our partners.", time: "14:00",
    people: ["Funmilayo Dosunmu", "Kingsley Amadi", "Aisha Mohammed", "Bukola Ojo", "Chukwudi Nnaji", "Grace Akpan", "Ismail Olatunji", "Oyinkansola Peters", "Rita Omoregie", "Tunji Sowande"],
    goal: { title: "Bring in 16 clients through partners", about: "The partner sent them, or we won them together.", from: 0, to: 16, now: 0, unit: "clients", parent: "clients", byTasks: true },
    measures: [
      { key: "lead", name: "Good leads passed to Sales", unit: "leads", target: 4, each: true, upTo: 2, feeds: "talks", say: ["Pass the {c} lead to Sales", "Call back {c} from the web form", "Follow up {c} after the webinar"] },
      { key: "sess", name: "Partner sessions held", unit: "sessions", target: 5, upTo: 1, say: ["Joint session with Dell for {c}", "Fortinet workshop with {c}", "Partner breakfast: invite {c}"] },
    ],
    won: ["Heights & Harbour Hotels", "Delta Crown Shipping", "Bluepeak Energy"],
    working: ["Harmattan Air Cargo", "Ironwood Steel"],
    jobs: [["Book the hall for the January security breakfast", "60 people. Victoria Island or Ikeja."], ["Write the Riverton Bottlers story", "What was wrong, what we did, what changed. Get their yes before it goes out."], ["Claim the partner marketing money from Fortinet", "The claim closes at month end."], ["Fix the contact form on the website", "It doesn't say thank you after you press send."], ["Plan six posts for January", "One idea each. No long words."], ["Get new roll-up banners printed", "Two. Use the new logo."]],
    routine: [["Post on LinkedIn", "WEEK"], ["Share the lead numbers with Sales", "WEEK"]],
  },
];

const NOTES = ["Wi-Fi was slow, so we did the first part by phone.", "Two people are on leave next week. Work is shared out.", "We dropped one target job, because the client moved the date.", "Good week. Everyone kept last week's promises but one.", "We need prices sooner. The Lead will talk to the vendor.", "Agreed: call the client before you send anything long."];
const COMMENTS = ["I called. They want it before Thursday.", "The first part is done. I'll finish tomorrow morning.", "Can you send me the last version?", "They asked for one more change. It's small.", "Thanks, that's clear now.", "I put the file in the shared folder.", "Please call me before you send it."];
const STUCK = ["I need the partner price before I can finish this.", "The client's gate pass isn't ready. Who can call them?", "I don't have access to the shared folder.", "Which of the two designs did we agree on?", "The part hasn't come. Can you check with the store?", "I need someone who knows this firewall."];

// ─── Putting it in ──────────────────────────────────────────────────────────

/** The same company every time: made-up luck, but always the same luck. */
function dice(seed: number) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, int: (a: number, b: number) => a + Math.floor(next() * (b - a + 1)), pick: <T>(list: readonly T[]) => list[Math.floor(next() * list.length)] };
}

const emailOf = (name: string) => `${name.toLowerCase().replace(/[^a-z ]/g, "").replace(/ +/g, ".")}@${EMAIL_AT}`;

async function add() {
  const org = await db.organization.findFirst({ orderBy: { createdAt: "asc" } });
  if (!org) throw new Error("There's no company yet.");
  if (await db.user.count({ where: { id: demo } })) return console.log("[demo-data] It's in already. Nothing to do.");

  const tz = safeTimeZone(org.timezone);
  const now = new Date();
  const d = dice(2027);
  const orgId = org.id;
  const passwordHash = await bcrypt.hash(process.env.DEMO_PASSWORD || crypto.randomBytes(32).toString("base64"), 12);
  const goalStart = new Date(now.getTime() - 66 * DAY);
  const goalEnd = new Date(now.getTime() + 110 * DAY);
  const weekStart = weekRange(tz, now).start;
  const p = localParts(now, tz);
  /** Five to midnight, `n` days from today, which is how the app writes a day. */
  const dayEnd = (n: number) => zonedTime(p.year, p.month, p.day + n, 23, 59, tz);

  const users: Prisma.UserCreateManyInput[] = [];
  const roles: Prisma.OrgMembershipCreateManyInput[] = [];
  const person = (id: string, name: string, role: "MD" | "MD_ASSISTANT" | "MEMBER") => {
    users.push({ id, name, email: emailOf(name), passwordHash, createdAt: new Date(goalStart.getTime() - 5 * DAY) });
    roles.push({ id: `demo-r-${id.slice(5)}`, userId: id, orgId, role });
    return id;
  };
  // One MD and one Assistant. If the company has its own, these are left out.
  const taken = new Set((await db.orgMembership.findMany({ where: { orgId, role: { in: ["MD", "MD_ASSISTANT"] } } })).map((m) => m.role));
  if (taken.size) throw new Error("The company already has a real MD or MD Assistant. Take the role off first.");
  const md = person("demo-u-md", MD, "MD");
  const assistant = person("demo-u-assistant", ASSISTANT, "MD_ASSISTANT");
  const staff = TEAMS.map((t) => t.people.map((name, i) => person(`demo-u-${t.key}-${i}`, name, "MEMBER")));
  const nameOf = new Map(users.map((u) => [u.id!, u.name]));

  const teams: Prisma.TeamCreateManyInput[] = TEAMS.map((t) => ({ id: `demo-t-${t.key}`, name: t.name, slug: `demo-${t.key}`, description: t.about, orgId, meetingDay: 1, meetingTime: t.time, createdAt: goalStart }));
  const teamRoles: Prisma.TeamMembershipCreateManyInput[] = TEAMS.flatMap((t, ti) => staff[ti].map((userId, i) => ({ id: `demo-m-${t.key}-${i}`, userId, teamId: `demo-t-${t.key}`, role: i === 0 ? ("LEAD" as const) : i === 1 ? ("DEPUTY" as const) : ("MEMBER" as const) })));

  const goal = (id: string, g: { title: string; about: string; from: number; to: number; now: number; unit: string }, more: Partial<Prisma.WIGCreateManyInput>): Prisma.WIGCreateManyInput => ({
    id, orgId, title: g.title, description: g.about, fromValue: g.from, toValue: g.to, currentValue: g.now, unit: g.unit, deadline: goalEnd, createdAt: goalStart, valueUpdatedAt: new Date(Math.max(weekStart.getTime() + 10 * HOUR, now.getTime() - 2 * DAY)), createdByUserId: md, ...more,
  });
  const goals = [
    goal("demo-g-co-clients", { title: "Win 40 new clients", about: "Sales and Partnerships add up here by themselves.", from: 0, to: 40, now: 0, unit: "clients" }, { source: "TEAM_GOALS" }),
    goal("demo-g-co-projects", { title: "Finish 30 projects on time", about: "Late projects cost us the next sale.", from: 0, to: 30, now: 0, unit: "projects" }, { source: "TEAM_GOALS" }),
    goal("demo-g-co-uptime", { title: "Keep client sites up 99.5% of the time", about: "Across all managed clients. Support sends the number.", from: 97.2, to: 99.5, now: 98.6, unit: "%" }, {}),
  ];
  const measures: Prisma.LeadMeasureCreateManyInput[] = [
    { id: "demo-l-talks", wigId: "demo-g-co-clients", name: "Talks with possible clients", unit: "talks", target: 80, targetType: "TOTAL", createdAt: goalStart },
    { id: "demo-l-steps", wigId: "demo-g-co-projects", name: "Installation steps finished", unit: "steps", target: 28, targetType: "TOTAL", createdAt: goalStart },
  ];
  TEAMS.forEach((t, ti) => {
    const more = { teamId: `demo-t-${t.key}`, createdByUserId: staff[ti][0] };
    goals.push(goal(`demo-g-${t.key}`, t.goal, { ...more, parentWigId: `demo-g-co-${t.goal.parent}`, source: t.goal.byTasks ? "TASKS" : "CONFIRM" }));
    if (t.second) goals.push(goal(`demo-g-${t.key}-2`, t.second, { ...more, parentWigId: `demo-g-co-${t.second.parent}` }));
    for (const m of t.measures) measures.push({ id: `demo-l-${t.key}-${m.key}`, wigId: `demo-g-${t.key}`, name: m.name, unit: m.unit, target: m.target, targetType: m.each ? "PER_PERSON" : "TOTAL", parentLeadMeasureId: m.feeds ? `demo-l-${m.feeds}` : null, createdAt: goalStart });
  });

  // ── Work already done, week by week
  const tasks: Prisma.TaskCreateManyInput[] = [];
  let n = 0;
  const task = (t: Omit<Prisma.TaskCreateManyInput, "id" | "orgId">) => {
    const id = `demo-k-${String(++n).padStart(4, "0")}`;
    tasks.push({ id, orgId, ...t });
    return id;
  };
  TEAMS.forEach((t, ti) => {
    const people = staff[ti];
    /** Some people are quicker than others, and stay that way. */
    const pace = people.map(() => 0.62 + d.next() * 0.62);
    const done = (m: Measure, who: number, amount: number, weeksAgo: number) => {
      const start = weekRange(tz, now, weeksAgo).start;
      const at = new Date(start.getTime() + d.int(0, 4) * DAY + (8 * 60 + d.int(20, 560)) * 60000);
      // This week isn't over: only what would have happened by now.
      if (at > now) return;
      const byLead = who > 1 && d.next() < 0.55;
      const made = new Date(at.getTime() - d.int(1, 4) * DAY);
      task({ title: d.pick(m.say).replace("{c}", d.pick(CLIENTS)), assigneeId: people[who], createdById: byLead ? people[d.int(0, 1)] : people[who], status: "DONE", leadMeasureId: `demo-l-${t.key}-${m.key}`, countValue: amount, deadline: d.next() < 0.7 ? new Date(at.getTime() + d.int(0, 2) * DAY) : null, createdAt: made, completedAt: at });
    };
    for (let w = WEEKS - 1; w >= 0; w--) {
      const season = 0.86 + (WEEKS - 1 - w) * 0.025;
      for (const m of t.measures) {
        if (m.each) people.forEach((_, who) => {
          let left = Math.round(m.target * pace[who] * season * (0.8 + d.next() * 0.45) * (who === 0 ? 0.4 : 1));
          while (left > 0) {
            const amount = Math.min(left, d.int(1, m.upTo));
            done(m, who, amount, w);
            left -= amount;
          }
        });
        else {
          let left = Math.round(m.target * season * (0.7 + d.next() * 0.45));
          while (left > 0) {
            const amount = Math.min(left, d.int(1, m.upTo));
            done(m, d.int(0, 9), amount, w);
            left -= amount;
          }
        }
      }
    }
  });

  // ── Results that moved a goal
  const entries: Prisma.GoalEntryCreateManyInput[] = [];
  const bump = (id: string, by: number) => {
    const g = goals.find((x) => x.id === id)!;
    g.currentValue = g.currentValue + by;
  };
  TEAMS.forEach((t, ti) => {
    const g = `demo-g-${t.key}`;
    const verb = t.goal.unit === "projects" ? "Hand over" : "Sign";
    t.won?.forEach((client, i, all) => {
      // The newest one hasn't been confirmed by the Lead yet, in two of the teams.
      const fresh = i === all.length - 1 && t.key !== "partners";
      const at = fresh ? new Date(now.getTime() - 30 * HOUR) : new Date(goalStart.getTime() + ((i + 1) * 58 * DAY) / all.length - d.int(0, 60) * HOUR);
      const who = staff[ti][d.int(2, 9)];
      const lead = nameOf.get(staff[ti][0])!;
      const id = task({ title: `${verb} ${client}`, assigneeId: who, createdById: staff[ti][0], status: "DONE", wigId: g, countValue: 1, outcome: fresh ? "CLAIMED" : "CONFIRMED", outcomeCheckedBy: fresh ? null : lead, resultNote: t.goal.unit === "projects" ? "The handover paper is signed." : "The contract is signed and filed.", createdAt: new Date(at.getTime() - 24 * DAY), completedAt: at, deadline: new Date(at.getTime() + 3 * DAY) });
      const entry = { delta: 1, createdAt: at, taskId: id, userId: who };
      entries.push({ id: `demo-e-${id.slice(7)}-a`, wigId: g, needsCheck: fresh, checkedBy: fresh ? null : lead, ...entry });
      entries.push({ id: `demo-e-${id.slice(7)}-b`, wigId: `demo-g-co-${t.goal.parent}`, viaWigId: g, needsCheck: fresh, checkedBy: fresh ? null : ASSISTANT, ...entry });
      bump(g, 1);
      bump(`demo-g-co-${t.goal.parent}`, 1);
    });
    t.working?.forEach((client, i) => {
      const who = staff[ti][2 + i];
      const big = task({ title: `${verb} ${client}`, assigneeId: who, createdById: staff[ti][0], status: "IN_PROGRESS", wigId: g, countValue: 1, deadline: dayEnd(18 + i * 9), createdAt: new Date(now.getTime() - (20 + i * 4) * DAY) });
      const parts = t.goal.unit === "projects" ? ["Finish the cabling", "Test with their team", "Get the paper signed"] : ["Agree the price", "Get legal's yes", "Get it signed"];
      parts.forEach((title, k) => task({ title: `${title}: ${client}`, assigneeId: who, createdById: who, parentTaskId: big, status: k === 0 ? "DONE" : k === 1 ? "IN_PROGRESS" : "TODO", completedAt: k === 0 ? new Date(now.getTime() - 3 * DAY) : null, deadline: dayEnd(k === 0 ? -2 : 5 + k * 6), createdAt: new Date(now.getTime() - 18 * DAY) }));
    });
  });

  // ── Work still to do
  const comments: Prisma.TaskCommentCreateManyInput[] = [];
  const helps: Prisma.HelpRequestCreateManyInput[] = [];
  const news: Prisma.NotificationCreateManyInput[] = [];
  const tell = (userId: string, type: string, title: string, body: string | undefined, link: string, hoursAgo: number) => news.push({ id: `demo-n-${news.length + 1}`, userId, type, payloadJson: { title, ...(body ? { body } : {}), link }, createdAt: new Date(now.getTime() - hoursAgo * HOUR) });
  const say = (taskId: string, authorId: string, body: string, hoursAgo: number) => comments.push({ id: `demo-c-${comments.length + 1}`, taskId, authorId, body, createdAt: new Date(now.getTime() - hoursAgo * HOUR) });
  const link = (id: string) => `/dashboard?task=${id}`;

  TEAMS.forEach((t, ti) => {
    const people = staff[ti];
    t.jobs.forEach(([title, about], i) => {
      const who = people[(i * 3 + 2) % 10];
      const from = i % 3 === 2 ? md : people[i % 2];
      const stuck = i === 1 || (i === 3 && ti % 2 === 0);
      const id = task({ title, description: about, assigneeId: who, createdById: from === who ? people[0] : from, status: stuck ? "BLOCKED" : i % 2 ? "IN_PROGRESS" : "TODO", deadline: dayEnd([1, -1, 4, 2, 8, 0, 12][i]), createdAt: new Date(now.getTime() - d.int(2, 9) * DAY) });
      if (from !== who) tell(who, "TASK_ASSIGNED", `${nameOf.get(from)} gave you a task: ${title}`, about, link(id), d.int(20, 90));
      if (i % 2 === 0) {
        say(id, who, d.pick(COMMENTS), 30);
        say(id, from, d.pick(COMMENTS), 26);
      }
      if (stuck) {
        const other = (ti + 1 + (i % 3)) % TEAMS.length;
        const helper = staff[other][i === 1 ? 0 : 4];
        const message = d.pick(STUCK);
        helps.push({ id: `demo-h-${helps.length + 1}`, taskId: id, requesterId: who, helperId: helper, message, createdAt: new Date(now.getTime() - 28 * HOUR) });
        tell(helper, "HELP_REQUESTED", `${nameOf.get(who)} needs your help: ${title}`, message, link(id), 28);
      }
    });
    t.routine.forEach(([title, repeat], i) => {
      for (const who of i === 0 ? people.slice(1, 6) : [people[0]]) task({ title, assigneeId: who, createdById: people[0], repeat, status: "TODO", deadline: dayEnd(repeat === "WORKDAY" ? (p.weekday === 5 ? 3 : p.weekday === 6 ? 2 : 1) : repeat === "WEEK" ? ((5 - p.weekday + 7) % 7 || 7) : 9), createdAt: new Date(now.getTime() - 6 * DAY) });
    });
    // The week ahead: everyone has something that counts toward their target.
    people.forEach((who, i) => {
      const each = t.measures.find((m) => m.each)!;
      const total = t.measures.find((m) => !m.each)!;
      for (let k = 0; k < (i === 0 ? 1 : 2); k++) {
        const m = k === 1 && i % 2 === 0 ? total : each;
        task({ title: d.pick(m.say).replace("{c}", d.pick(CLIENTS)), assigneeId: who, createdById: i > 1 && k === 0 ? people[d.int(0, 1)] : who, leadMeasureId: `demo-l-${t.key}-${m.key}`, countValue: d.int(1, m.upTo), status: k === 0 && i % 4 === 1 ? "IN_PROGRESS" : "TODO", deadline: dayEnd(i % 7 === 3 && k === 0 ? -2 : d.int(1, 6)), createdAt: new Date(now.getTime() - d.int(1, 5) * DAY) });
      }
    });
  });

  // ── Tasks for another team, waiting for that team's yes
  for (const [from, to, title, about] of [[0, 1, "Join the Harmattan Air Cargo call", "Tuesday, 11 am. They will ask about the firewall."], [2, 3, "Take over monitoring for Oakfield Schools", "The site is live. The list of devices is attached to the project."], [4, 0, "Give me three clients for the January story page", "Happy ones, please."]] as const) {
    const id = task({ title, description: about, assigneeId: staff[to][5], createdById: staff[from][0], status: "AWAITING_APPROVAL", deadline: dayEnd(4), createdAt: new Date(now.getTime() - 9 * HOUR) });
    for (const lead of staff[to].slice(0, 2)) tell(lead, "TASK_APPROVAL_NEEDED", `${nameOf.get(staff[from][0])} wants to give ${nameOf.get(staff[to][5])} a task`, `"${title}" needs your approval before it reaches them.`, link(id), 9);
  }

  // ── The MD's own list, and the Assistant's
  for (const [who, title, about, days] of [[md, "Read the five team updates before Monday", null, 0], [md, "Call the CEO of Lagoon Crest Bank", "Ask what would make them sign in January.", 2], [md, "Decide on the second support van", "Suleiman sent two quotes.", 5], [assistant, "Get last week's numbers from Finance", null, 1], [assistant, "Set the date for the January company meeting", "Not the week of the 11th.", 3]] as const)
    task({ title, description: about, assigneeId: who, createdById: md, status: "TODO", deadline: dayEnd(days), createdAt: new Date(now.getTime() - 3 * DAY) });

  // ── Meetings so far
  const meetings: Prisma.MeetingCreateManyInput[] = [];
  const came: Prisma.MeetingAttendeeCreateManyInput[] = [];
  const met = (id: string, teamId: string | null, time: string, by: string, who: string[]) => {
    for (let w = 7; w >= 0; w--) {
      const [h, m] = time.split(":").map(Number);
      const at = new Date(weekRange(tz, now, w).start.getTime() + (h * 60 + m + d.int(0, 6)) * 60000);
      const end = new Date(at.getTime() + d.int(18, 34) * 60000);
      if (end > now) continue;
      const mid = `demo-v-${id}-${w}`;
      meetings.push({ id: mid, orgId, teamId, startedById: by, startedAt: at, endedAt: end, notes: d.pick(NOTES) });
      for (const userId of who) if (userId === by || d.next() < 0.88) came.push({ meetingId: mid, userId });
    }
  };
  TEAMS.forEach((t, ti) => met(t.key, `demo-t-${t.key}`, t.time, staff[ti][0], staff[ti]));
  met("leaders", null, "16:00", md, [md, assistant, ...staff.map((s) => s[0])]);

  await db.$transaction(
    async (tx) => {
      await tx.user.createMany({ data: users });
      await tx.orgMembership.createMany({ data: roles });
      await tx.team.createMany({ data: teams });
      await tx.teamMembership.createMany({ data: teamRoles });
      await tx.wIG.createMany({ data: goals });
      await tx.leadMeasure.createMany({ data: measures });
      await tx.task.createMany({ data: tasks });
      await tx.goalEntry.createMany({ data: entries });
      await tx.taskComment.createMany({ data: comments });
      await tx.helpRequest.createMany({ data: helps });
      await tx.meeting.createMany({ data: meetings });
      await tx.meetingAttendee.createMany({ data: came });
      await tx.notification.createMany({ data: news });
      // The leaders' meeting belongs to the company itself, so it's only set when it's empty.
      if (org.meetingDay === null) await tx.organization.update({ where: { id: orgId }, data: LEADERS_MEET });
    },
    { timeout: 120_000, maxWait: 20_000 },
  );
  console.log(`[demo-data] In: ${users.length} people, ${teams.length} teams, ${goals.length} goals, ${tasks.length} tasks, ${meetings.length} meetings.`);
}

/** The company's own setting. Removing empties it again, but only while it's still exactly this. */
const LEADERS_MEET = { meetingDay: 1, meetingTime: "16:00", meetingLink: null };

// ─── Taking it out ──────────────────────────────────────────────────────────

/** Also takes whatever was done with it since: tasks given to these people, goals and meetings in these teams. */
async function remove() {
  const gone = await db.$transaction(
    async (tx) => {
      const users = (await tx.user.findMany({ where: { id: demo }, select: { id: true } })).map((u) => u.id);
      const who = { in: users };
      const teams = (await tx.team.findMany({ where: { id: demo }, select: { id: true } })).map((t) => t.id);
      const wigs = (await tx.wIG.findMany({ where: { OR: [{ id: demo }, { teamId: { in: teams } }, { createdByUserId: who }] }, select: { id: true } })).map((w) => w.id);
      const lms = (await tx.leadMeasure.findMany({ where: { wigId: { in: wigs } }, select: { id: true } })).map((l) => l.id);

      const tasks = await tx.task.deleteMany({ where: { OR: [{ id: demo }, { assigneeId: who }, { createdById: who }] } });
      // Real tasks stay. They only lose their link to what's going.
      await tx.task.updateMany({ where: { approvedById: who }, data: { approvedById: null } });
      await tx.task.updateMany({ where: { leadMeasureId: { in: lms } }, data: { leadMeasureId: null } });
      await tx.task.updateMany({ where: { wigId: { in: wigs } }, data: { wigId: null, outcome: null } });
      await tx.taskComment.deleteMany({ where: { authorId: who } });
      await tx.helpRequest.deleteMany({ where: { OR: [{ requesterId: who }, { helperId: who }] } });
      await tx.goalEntry.deleteMany({ where: { OR: [{ id: demo }, { wigId: { in: wigs } }] } });
      await tx.leadMeasure.updateMany({ where: { parentLeadMeasureId: { in: lms } }, data: { parentLeadMeasureId: null } });
      await tx.leadMeasure.deleteMany({ where: { id: { in: lms } } });
      await tx.wIG.updateMany({ where: { parentWigId: { in: wigs } }, data: { parentWigId: null } });
      await tx.wIG.deleteMany({ where: { id: { in: wigs } } });
      await tx.meeting.deleteMany({ where: { OR: [{ id: demo }, { teamId: { in: teams } }, { startedById: who }] } });
      await tx.meetingAttendee.deleteMany({ where: { userId: who } });
      await tx.meetingGuest.deleteMany({ where: { OR: [{ userId: who }, { addedById: who }, { teamId: { in: teams } }] } });
      await tx.notification.deleteMany({ where: { userId: who } });
      await tx.auditLog.deleteMany({ where: { OR: [{ actorUserId: who }, { entityId: demo }] } });
      await tx.deletedTask.deleteMany({ where: { deletedById: who } });
      await tx.deviceChange.deleteMany({ where: { userId: who } });
      await tx.passwordResetToken.deleteMany({ where: { userId: who } });
      await tx.invite.deleteMany({ where: { OR: [{ invitedByUserId: who }, { teamId: { in: teams } }] } });
      await tx.inviteToken.deleteMany({ where: { createdByUserId: who } });
      await tx.apiKey.deleteMany({ where: { userId: who } });
      await tx.teamMembership.deleteMany({ where: { OR: [{ userId: who }, { teamId: { in: teams } }] } });
      await tx.orgMembership.deleteMany({ where: { userId: who } });
      await tx.team.deleteMany({ where: { id: { in: teams } } });
      await tx.user.deleteMany({ where: { id: who } });
      await tx.organization.updateMany({ where: users.length ? LEADERS_MEET : { id: "none" }, data: { meetingDay: null, meetingTime: null } });
      return { people: users.length, teams: teams.length, goals: wigs.length, tasks: tasks.count };
    },
    { timeout: 120_000, maxWait: 20_000 },
  );
  console.log(`[demo-data] Out: ${gone.people} people, ${gone.teams} teams, ${gone.goals} goals, ${gone.tasks} tasks.`);
}

const what = process.argv[2];
const run = async () => {
  if (what === "add") return add();
  if (what === "remove") return remove();
  if (what === "refresh") return remove().then(add);
  throw new Error("Say add, remove or refresh.");
};
run().then(
  () => process.exit(0),
  (error) => {
    console.error("[demo-data] failed:", error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
