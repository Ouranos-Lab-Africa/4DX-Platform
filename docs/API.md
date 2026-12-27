# Connecting other apps to 4DX

There are two directions, and both are set up in 4DX under **Admin > Connections**.

| You want | Use |
| --- | --- |
| The CRM to add tasks or move goals in 4DX | A **key**, and the addresses below |
| The CRM to hear when something happens in 4DX | **Tell another app** (webhooks) |

No-code tools such as Zapier, Make, n8n and Power Automate can do both: they can call a web address with a header, and they can give you a webhook address.

## Letting an app in

Make a key. It works as one person: the app can do what that person can do, under their name, and nothing more. The easiest way is to add a person called "CRM" first, and put them where they belong:

- **To move a team's goals** (a deal is won, the Sales goal goes up by 1): make them a Member of that team. The Team Lead is asked "Is that right?" each time. As the team's Deputy, nobody is asked.
- **To give tasks to a team:** make them that team's Deputy or Lead.
- **To give tasks to anyone, or change company goals:** pick the MD or the MD Assistant.

One app can have several keys, one for each job.

Send the key with every call:

```
Authorization: Bearer 4dx_...
```

The address is your 4DX site followed by `/api/v1`. Bodies and answers are JSON. A good answer is `{ "data": ... }`. A refusal is `{ "error": "why, in plain words" }` with a 4xx status. A key can make 120 calls a minute.

| Call | What it does |
| --- | --- |
| `GET /me` | Who this key works as. Good for a first try |
| `GET /people` | Everyone, and whether this key may give them tasks |
| `GET /teams` | Teams |
| `GET /goals` | Open goals: `now`, `target`, `movedBy`, and their weekly targets |
| `POST /goals/:id/progress` | Move a goal: `{ "add": 1, "note": "Zenith Bank signed" }`, or `{ "set": 12 }` |
| `POST /work` | Write down something a person has already done, see below |
| `GET /tasks` | Unfinished tasks. Add `?person=email` for one person, `?done=true` for finished ones |
| `POST /tasks` | Make a task |
| `GET /tasks/:id` | One task |
| `PATCH /tasks/:id` | Change a task this key made: any of the fields below except `person` |
| `POST /tasks/:id/status` | `{ "status": "DONE" }`, only for tasks this key's person has. `TODO`, `IN_PROGRESS` and `BLOCKED` work too |
| `POST /tasks/:id/comments` | `{ "text": "..." }` |

Fields of a task: `title` (needed), `description`, `deadline` (`2027-01-31T17:00:00+01:00`, or just `2027-01-31` for 5 pm that day), `person` (email or id; left out, it's the key's own person), and one of `goalId` or `weeklyTargetId` for what it counts toward, with `amount` for how much.

```bash
curl -X POST https://YOUR-4DX-SITE/api/v1/tasks \
  -H "Authorization: Bearer $KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: deal-8841-demo" \
  -d '{"title":"Set up the demo for Zenith Bank","person":"ada@example.com","deadline":"2027-01-15T12:00:00+01:00"}'
```

**Sending twice by accident.** Put an `Idempotency-Key` header on every `POST` and `PATCH`, made from something that stays the same, such as the deal's number and what happened to it. If the same call arrives again, nothing is done twice and the answer is `{ "data": null, "alreadyDone": true }`.

**Work already done.** When the CRM sees that someone held a meeting or closed a deal, send `POST /work`:

```json
{ "title": "Deal won: Zenith Bank", "person": "ada@example.com", "goalId": "...", "amount": 1, "day": "2027-01-15" }
```

Use `weeklyTargetId` in place of `goalId` for everyday work, like meetings. It shows up as finished work under that person's name. The key's person must be someone who can give them tasks, such as the MD. A goal's lead is always asked "Is that right?".

**Moving a goal.** How `add` works depends on the goal's `movedBy`:

- `TASKS`: written down as finished work by the key's person. If that person doesn't run the goal, its lead is asked "Is that right?", and the answer says `needsCheck: true`.
- `CONFIRM`: the number changes. The key's person must be allowed to change it.
- `TEAM_GOALS`: it adds up its teams' goals, so move the team's goal instead.

## Telling an app

Add its webhook address and pick what it should hear about. 4DX sends a `POST` with JSON:

```json
{
  "id": "cmjo...", "event": "goal.moved", "at": "2026-12-27T09:15:00.000Z",
  "goal": { "id": "...", "title": "Sign 30 new clients", "unit": "clients", "from": 0, "now": 12, "target": 30, "status": "ACTIVE", "deadline": "...", "team": { "id": "...", "name": "Sales" }, "link": "..." },
  "change": 1
}
```

| Event | When | Carries |
| --- | --- | --- |
| `task.created` | A task is made. `status` is `AWAITING_APPROVAL` if someone must approve it first | `task` |
| `task.done` | A task is finished. For a task that counts toward a goal, `result` is `CLAIMED`, `CONFIRMED` or `LOST` | `task` |
| `task.stuck` | Someone is stuck | `task` |
| `goal.moved` | A goal's number changes, up or down | `goal`, `change` |
| `goal.closed` | A goal is closed: `ACHIEVED`, `MISSED` or `ABANDONED` | `goal` |
| `test` | Someone pressed Test | `message` |

Answer with any 2xx status within 10 seconds. Otherwise 4DX tries again after 1 minute, 5 minutes, 30 minutes, 2 hours, 12 hours and a day. Messages can arrive twice or out of order, so use `id` to skip repeats and `at` to tell which is newer.

**Checking it's really 4DX.** Each message has `X-4DX-Signature: t=<time>,v1=<signature>`. The signature is the HMAC-SHA256, in hex, of `<time>.<the raw body>`, using the secret shown when you added the app. Refuse a message whose signature is wrong, or whose time is more than five minutes off.

```js
const [t, v1] = req.headers["x-4dx-signature"].split(",").map((p) => p.split("=")[1]);
const good = crypto.createHmac("sha256", SECRET).update(`${t}.${rawBody}`).digest("hex");
const real = crypto.timingSafeEqual(Buffer.from(v1), Buffer.from(good)) && Math.abs(Date.now() / 1000 - t) < 300;
```

## Horizon, our CRM

Horizon has the other half: `apps/integrations/fourdx.py`. A deal marked won adds 1 to a goal, and logged meetings, demos and calls count toward weekly targets, each under the rep who did it (matched by email). To switch it on:

1. In 4DX, Admin > Connections > Make a key. Pick the MD.
2. In Horizon's settings, for the core service and its worker: `FOURDX_URL` (this site), `FOURDX_API_KEY` (**secret**), `FOURDX_WON_GOAL_ID`, and `FOURDX_ACTIVITY_TARGETS`, such as `meeting:TARGET_ID,demo:TARGET_ID`.
3. Run `python manage.py fourdx_check` there. It lists the goals and targets with their ids, and says what's missing.

If the CRM both sends to 4DX and listens to it, make sure it doesn't answer its own changes: tasks it made have the key's person in `createdBy`.
