# Handing 4DX over

Everything needed to run 4DX is in this repo, except the secrets and the data.

## Where things are now

| Part | Where | Name |
| --- | --- | --- |
| Code, private | GitHub, `Ouranos-Lab-Africa/4dx-app`, branch `main` | |
| Code the site builds from | GitHub, `Ouranos-Lab-Africa/4DX-Platform` (public), branch `launch` | Kept until the site moves to the company's Render account, which can read `4dx-app` |
| Site | Render, Yaga King's Workspace, Frankfurt, free plan | `4dx-app-6j4k`, made by the Blueprint `4dx-launch` |
| Database | Neon, King's Lot Writing, Frankfurt, free plan. In use since 27 Dec 2026 | project `4dx`, database `fourdx` |
| Old trial database | Render, same workspace. Not used any more; it expires on 25 Jan 2027 | `4dx-db` |
| Emails | Ready for Gmail and Outlook | see "Gmail, for now" and "Linking Outlook" |
| CRM (Horizon) and other apps | Horizon's half is written (`apps/integrations/fourdx.py` in horizon-core), not switched on yet | see [API.md](API.md) |
| Web address | `4dx.ouranos.com.ng` is added on Render. It works once Go54, where the domain is managed, has the record: CNAME, name `4dx`, value `fourdx-app-6j4k.onrender.com`. Then set `NEXTAUTH_URL` to `https://4dx.ouranos.com.ng` on Render, and `SITE_URL` in the GitHub repo | |

The first 4DX is separate: https://4dxfrontend.vercel.app, with its own database, and a Render backend built from `main`. It has its own repos. Don't push this code to the `main` branch of `4DX-Platform`: that can redeploy the old backend.

## Settings

Set on the Render service's Environment page. `.env.example` lists them all.

| Setting | What it is | Who sets it |
| --- | --- | --- |
| `DATABASE_URL` | The database's address. **Secret** | A person copies the pooled address from Connect in Neon |
| `ADMIN_PASSWORD` | The first Admin's password. **Secret** | Render makes it. Read it there, sign in, change it in the app, then delete it |
| `NEXTAUTH_SECRET` | Signs people's sessions, and locks the saved Outlook permission. **Secret** | Render makes it |
| `COMPANY_NAME`, `COMPANY_TIMEZONE`, `ADMIN_NAME`, `ADMIN_EMAIL` | Used once, when the database is empty | Already set |
| `NEXTAUTH_URL` | Only if the site gets its own domain | A person |
| `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` (**secret**), `MICROSOFT_TENANT_ID` | Outlook email, and "Sign in with Outlook" | A person, see below |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (**secret**) | Email from a Gmail mailbox, until Outlook is ready | A person, see "Gmail, for now" |
| `RESEND_API_KEY` (**secret**), `EMAIL_FROM` | Only for sending without Outlook | A person, if wanted |

## Gmail, for now

It goes over the web, because Render's free plan blocks the usual email ports.

1. In console.cloud.google.com, make a project and turn on the Gmail API.
2. Under Google Auth Platform, choose External and fill in the name and contact email. On its Branding page, give the home page (`https://YOUR-SITE/login`) and the privacy page (`https://YOUR-SITE/privacy`), or "Publish app" stays grey. Then press "Publish app" under Audience. While it's only in testing, Google ends the link after 7 days.
3. Under Clients, make a "Web application" client. Its redirect address is `https://YOUR-SITE/api/gmail/callback`.
4. On Render's Environment page, fill in `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` and save.
5. In 4DX, sign in as Admin, open Admin > Connections and press "Link Gmail". Google says it hasn't checked the app: that's expected for our own app. Tick the box that lets 4DX send email. Then press "Send me a test".

## Moving from Gmail to Outlook

Do "Linking Outlook" below. Once the Microsoft settings are in, "Switch to Outlook" shows up under the Gmail mailbox. Gmail keeps sending until the switch works, then Outlook takes over. Nothing else changes. Afterwards, take the `GOOGLE_` settings off Render and remove 4DX under the Gmail account's third-party access.

## Linking Outlook

Once, by someone who may add apps in the company's Microsoft account:

1. Open entra.microsoft.com, then App registrations, then New registration. Name it 4DX and pick "Accounts in this organizational directory only".
2. Under Authentication, add the platform Web with two redirect addresses: `https://YOUR-SITE/api/outlook/callback` and `https://YOUR-SITE/api/auth/callback/azure-ad`.
3. Under API permissions, add Microsoft Graph, Delegated: `Mail.Send`, `User.Read` and `offline_access`. If the company requires it, press "Grant admin consent".
4. Under Certificates & secrets, make a client secret. Note the day it runs out: emails stop then, until a new one is put in.
5. On Render's Environment page, fill in the three `MICROSOFT_` settings and save.
6. In 4DX, sign in as Admin, open Admin > Connections and press "Link Outlook". Sign in as the mailbox emails should come from, then press "Send me a test".

4DX can only send from that mailbox. It can't read it. The permission is kept encrypted in the database. If `NEXTAUTH_SECRET` changes, link again.

"Sign in with Outlook" shows up on the sign-in page by itself after step 5. It only lets in people an Admin has added, by their email address.

## Moving it to the main account

1. **Code.** On GitHub, open the repo's Settings and choose Transfer ownership.
2. **Database.** In Neon, transfer the project to the main account's organization. The data and address stay the same. Or start fresh with a new project: the tables and first Admin are made on the first start.
3. **Site.** In the main account's Render, choose New, then Blueprint, pick the repo, and fill in the settings above. `render.yaml` holds the rest. If `NEXTAUTH_SECRET` changes, everyone signs in again and Outlook has to be linked again.
4. **Check** that you can sign in at the new address and that people, goals and tasks are there.
5. **Then** remove the old Render service. Don't run both on one database for long: both would try to send the reminders.
6. Reset the database password in Neon, so the old account's copy stops working, and update `DATABASE_URL`.

## Releasing a change

Push to `main`, wait for the green check on GitHub, then press Manual Deploy on Render. Each start brings the database's tables up to date first.

## The demo company

It was taken out of the live site on 30 December 2026. It's a made-up MD, MD Assistant and five teams of ten, to look at 4DX with. To put it back, set `DEMO_DATA` to `add`. `scripts/demo-data.ts` made them. Every id starts with `demo-`, and every address ends in `@team.ouranos.com.ng`, which can't get email.

- **Take it out:** on Render, set `DEMO_DATA` to `remove` and deploy. Then delete the setting. It also takes out tasks given to or made by those people, and goals and meetings in those teams. Real people, and tasks between them, stay.
- **Make it fresh again** (its weeks move with the calendar): the same, with `refresh`.
- **Sign in as one of them:** as Admin, press the three dots by their name and give them a password.

Take it out before real teams start, and before linking Outlook.

## Limits of free hosting

- A free site sleeps after 15 quiet minutes and takes up to a minute to wake up. So on work days 4DX visits itself every 10 minutes from 6:00 to 19:00 in Lagos (`server/keepAwake.ts`). At night and on weekends it sleeps until someone opens it, and reminders due then don't go out.
- A workspace gets 750 free hours a month for all its sites together. 4DX uses at most 299 to stay awake, and Cradle, in the same workspace, does the same. **Don't add a third free web service there.** If the hours run out, Render stops all of them until next month. If 4DX is ever alone there, `KEEP_AWAKE` set to `always` keeps it up day and night.
- Asleep, 4DX can't wake itself, so `.github/workflows/wake.yml` opens it each work morning. GitHub only runs timers that are on the `main` branch, so the same file must be there too: change both together.
- Render's paid Starter plan never sleeps. Then delete `wake.yml` and set `KEEP_AWAKE` to `no`.
- If the site's address changes, set the `SITE_URL` variable in the GitHub repo (Settings > Secrets and variables > Actions > Variables).
- Neon's free plan holds 1 GB.
