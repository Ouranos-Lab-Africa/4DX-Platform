# 4DX Platform — Product Spec

The platform runs the 4 Disciplines of Execution (McChesney, Covey, Huling):

> **One goal → a few drivers (lead measures) → tasks that tick them off → a weekly team call → a scoreboard that shows where we stand and who is on track.**

Everything in the app serves that loop. If a screen does not help someone do, track or discuss the work, it does not belong.

---

## 1. Structure: two levels, linked

```
ORGANIZATION (MD + MD Assistant)
  Org WIG            e.g. "Active corporate clients 40 → 70 by 31 Dec"   (max 3 active)
   ├─ Org lead measures   e.g. "12 product demos / week (company total)"
   └─ Tasks from the MD, usually to team leads

          ▼ every team WIG must support an org WIG

TEAM (Lead + Deputy + Members)
  Team WIG           e.g. "New corporate clients signed 0 → 20 by 31 Dec"  (max 3 active, each supports an org WIG)
   ├─ Team lead measures  e.g. "3 demos / person / week"  ── may feed ──▶ an org lead measure
   └─ Tasks
```

- **WIG (Wildly Important Goal):** "from X to Y by date". At most **3 active WIGs** at org level and at most **3 active WIGs per team**. Any number of lead measures per WIG.
- **The WIG number is updated by hand:** the MD or Assistant for org WIGs, the Lead or Deputy for team WIGs.
- **Every team WIG must support an org WIG.** A team can't create a WIG until the MD has set at least one org WIG.
- **Lead measures fill automatically** from tasks that are linked to them and marked Done, in the week they were completed. Weeks start on Monday in the organization's timezone.
- A **team lead measure may feed one org lead measure** of the org WIG it supports. Every count on the team lead measure then also counts on the org lead measure. Nobody enters anything twice.
- **Lead measure targets** are weekly, and either **per person** (default for team lead measures; the team target is per-person × the number of Members and Deputy on the team) or **total** (default for org lead measures).

## 2. Roles

| Role | Level | Notes |
|---|---|---|
| **Admin** | Org | Sets up the organization, users and teams. Does not set goals or assign tasks. Can't also be MD or MD Assistant. |
| **MD** | Org | Owns org WIGs and org lead measures. Assigns tasks to anyone, with no approval. Sees everything. One per org. Not a member of any team. |
| **MD Assistant** | Org | The MD's deputy: can do everything the MD can, except assign tasks to the MD. One per org. Not a member of any team. |
| **Team Lead** | Team | Owns team WIGs and lead measures, assigns tasks, runs the weekly meeting. One per team. |
| **Deputy** | Team | Does most of what the Lead does inside the team. One per team. |
| **Member** | Team | Does tasks, creates tasks for themselves. |

A person has exactly one org role (Admin, MD, MD Assistant or Member). Team roles sit on top of the Member org role.

### Who can assign a task to whom

| Assigner | Can assign to | Approval |
|---|---|---|
| Anyone (except Admin) | Themselves | – |
| MD | Any user except Admins | None |
| MD Assistant | Any user except Admins and the MD | None |
| Team Lead | Members and Deputies of **their own team** | None |
| Team Lead | Members and Deputies of **another team** | That person's Team Lead **or** Deputy must approve |
| Deputy | Members of **their own team** (not the Lead) | None |
| Member | Nobody else | – |

No Team Lead or Deputy can assign to a Team Lead, an Admin, the MD or the MD Assistant.

If the person belongs to several teams, a Lead or Deputy of **any** of those teams can approve.

### Who sees which tasks

| Role | Sees |
|---|---|
| MD, MD Assistant | Every task in the organization |
| Team Lead, Deputy | Every task of every person on their team (including the Lead's own and personal tasks), plus tasks they created |
| Member | Their own tasks |
| Anyone asked for help | The task they were asked to help with |

- Leads and Deputies can **view and comment** on a member's personal tasks but can't edit them.
- A task's creator can edit or delete it.
- The person assigned a task changes its status.

## 3. Tasks

| Field | |
|---|---|
| Title | required |
| Description | instructions, so the person understands the task |
| Deadline | optional |
| Assignee | defaults to "me" |
| Counts toward | optional lead measure + how much it counts (default 1) |

- **Statuses:** To do → In progress → Done, plus **Blocked**.
- Cross-team tasks start as **Awaiting approval**. They become **To do** once approved, or **Declined** with a reason. The assignee doesn't see a task until it's approved.
- **Blocked → ask for help:** the person picks **any user in the app** and writes a message. The helper sees the request on their home page, can open the task and reply in its comments. The request closes when the task is unblocked or the helper marks it resolved.
- **Sub-tasks (one level):** the assignee of a task can break it into sub-tasks for people they're allowed to assign to. This is how an MD task trickles down: the MD gives "Prepare pricing deck" to the Sales Lead, and the Lead splits it among the team. **The parent completes automatically once every sub-task is Done.**
- **Only tasks linked to a lead measure count toward it.** Unlinked tasks are just tasks.
- **Quick log:** "+ Log 3 calls" on a lead measure creates a completed, linked task for the current user, for work done without a task.

## 4. Weekly meeting (whole team, on a call)

- Each team sets a **day, time and call link** (Google Meet, Zoom, Teams or anything else). The organization sets the same for the **leadership meeting**: MD, Assistant and all Team Leads.
- **15 minutes before:** an in-app notification and email reminder.
- **From 15 minutes before to 1 hour after:** a banner for everyone in that meeting: "Weekly meeting is on — **Join call**". The call happens outside the app.
- **Meeting screen**, run by the Lead or Deputy (MD or Assistant for leadership) and shared on the call:
  1. **Scoreboard:** WIG progress and last week's lead measures per person
  2. **Blockers:** blocked tasks and open help requests, to clear on the call
  3. **This week:** tasks created on the spot, linked to lead measures
- **End meeting** saves a record: date, attendees, notes. Missed weeks show in the team's history.

## 5. Scoreboard

- **Team:** WIG progress with on track / behind (actual progress against straight-line expected progress to the deadline), lead measures this week, and a **people table**: lead-measure progress against their target, tasks done this week, overdue and blocked counts, coloured green, amber or red.
- **Org (MD, Assistant):** org WIGs with their supporting team WIGs, org lead measures (direct tasks + fed team lead measures), and one row per team, coloured green, amber or red.

Colours: green ≥ 90% of the week's target pace, amber ≥ 60%, red below that.

## 6. Navigation

| Page | Who | What |
|---|---|---|
| **My Week** (home) | everyone except Admin-only | My tasks (overdue / this week / later / no date), my lead-measure progress, help requests to me, approvals waiting (Leads, Deputies), quick add. A setup checklist for new Leads and MDs. |
| **Tasks** | everyone | The full list. Filters by role: Mine / Team / Person / Blocked / Awaiting approval / Sent to other teams. |
| **Scoreboard** | everyone | Team scoreboard. MD and Assistant see the org scoreboard. Goals and lead measures are edited here. |
| **Meeting** | everyone | The weekly meeting screen and history. |
| **Team** | everyone | Members and roles, meeting time and call link. |
| **Admin** | Admin | Organization, users (and org roles), teams (Lead, Deputy, members). |

A person in several teams switches team with a picker on team pages. Their role in each team only affects what they can do there.

## 7. Data kept from the old version

Users (login, name, email, password), organizations, teams and team memberships are kept. Old WIGs, lead measures, activity logs, weekly sessions and commitments are removed.
