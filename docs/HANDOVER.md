# Handing 4DX over

Everything needed to run 4DX is in this repo, except the secrets and the data.

## Where things are now

| Part | Where | Name |
| --- | --- | --- |
| Code | GitHub, `Ouranos-Lab-Africa/4dx-platform`, branch `launch` | |
| Site | Render, Yaga King's Workspace, Frankfurt, free plan | `4dx-app-6j4k`, made by the Blueprint `4dx-launch` |
| Database | Neon, King's Lot Writing, Frankfurt, free plan | project `4dx`, database `fourdx` |
| Emails | Not set up yet | needs a Resend key |

The first 4DX is separate: https://4dxfrontend.vercel.app, with its own database, and a Render backend built from `main`. Pushing to `main` can redeploy that backend, so merge there only once the first 4DX is switched off.

## Settings

Set on the Render service's Environment page. `.env.example` lists them all.

| Setting | What it is | Who sets it |
| --- | --- | --- |
| `DATABASE_URL` | Neon's pooled address. **Secret** | A person, copied from Connect in Neon |
| `ADMIN_PASSWORD` | The first Admin's password. **Secret** | A person. Delete it after the first sign-in |
| `NEXTAUTH_SECRET` | Signs people's sessions. **Secret** | Render makes it |
| `COMPANY_NAME`, `COMPANY_TIMEZONE`, `ADMIN_NAME`, `ADMIN_EMAIL` | Used once, when the database is empty | Already set |
| `NEXTAUTH_URL` | Only if the site gets its own domain | A person |
| `RESEND_API_KEY`, `EMAIL_FROM` | Emails | A person, later |

## Moving it to the main account

1. **Code.** On GitHub, open the repo's Settings and choose Transfer ownership, or push this branch to a repo in the main account.
2. **Database.** In Neon, transfer the project to the main account's organization. The data and address stay the same. Or start fresh with a new project: the tables and first Admin are made on the first start.
3. **Site.** In the main account's Render, choose New, then Blueprint, pick the repo and the `launch` branch, and fill in the settings above. `render.yaml` holds the rest. If `NEXTAUTH_SECRET` changes, everyone signs in again.
4. **Check** that you can sign in at the new address and that people, goals and tasks are there.
5. **Then** remove the old Render service. Don't run both on one database for long: both would try to send the reminders.
6. Reset the database password in Neon, so the old account's copy stops working, and update `DATABASE_URL`.

## Releasing a change

Push to `launch`, wait for the green check on GitHub, then press Manual Deploy on Render. Each start brings the database's tables up to date first.

## Limits of free hosting

- The site sleeps after 15 quiet minutes and takes about a minute to wake up.
- Reminders and morning summaries are not sent while it sleeps. Render's paid Starter plan keeps it awake.
- Neon's free plan holds 1 GB.
