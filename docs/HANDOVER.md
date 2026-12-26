# Handing 4DX over

Everything needed to run 4DX is in this repo, except the secrets and the data.

## Where things are now

| Part | Where | Name |
| --- | --- | --- |
| Code | GitHub, `Ouranos-Lab-Africa/4dx-app` (private), branch `main` | |
| First copy | GitHub, `Ouranos-Lab-Africa/4DX-Platform` (public), branch `launch` | Render built from here first. Once the site is switched to `4dx-app`, it isn't needed |
| Site | Render, Yaga King's Workspace, Frankfurt, free plan | `4dx-app-6j4k`, made by the Blueprint `4dx-launch` |
| Database for the trial | Render, same workspace, free plan. **Expires 30 days after it was made (26 Dec 2026)** | `4dx-db`, made by the same Blueprint |
| Database for real work | Neon, King's Lot Writing, Frankfurt, free plan. Empty and ready | project `4dx`, database `fourdx` |
| Emails | Not set up yet | needs a Resend key |

The first 4DX is separate: https://4dxfrontend.vercel.app, with its own database, and a Render backend built from `main`. It has its own repos. Don't push this code to the `main` branch of `4DX-Platform`: that can redeploy the old backend.

## Settings

Set on the Render service's Environment page. `.env.example` lists them all.

| Setting | What it is | Who sets it |
| --- | --- | --- |
| `DATABASE_URL` | The database's address. **Secret** | Render, for the trial. For Neon, a person copies the pooled address from Connect in Neon |
| `ADMIN_PASSWORD` | The first Admin's password. **Secret** | Render makes it. Read it there, sign in, change it in the app, then delete it |
| `NEXTAUTH_SECRET` | Signs people's sessions. **Secret** | Render makes it |
| `COMPANY_NAME`, `COMPANY_TIMEZONE`, `ADMIN_NAME`, `ADMIN_EMAIL` | Used once, when the database is empty | Already set |
| `NEXTAUTH_URL` | Only if the site gets its own domain | A person |
| `RESEND_API_KEY`, `EMAIL_FROM` | Emails | A person, later |

## Moving it to the main account

1. **Code.** On GitHub, open the repo's Settings and choose Transfer ownership.
2. **Database.** In Neon, transfer the project to the main account's organization. The data and address stay the same. Or start fresh with a new project: the tables and first Admin are made on the first start.
3. **Site.** In the main account's Render, choose New, then Blueprint, pick the repo, and fill in the settings above. `render.yaml` holds the rest. If `NEXTAUTH_SECRET` changes, everyone signs in again.
4. **Check** that you can sign in at the new address and that people, goals and tasks are there.
5. **Then** remove the old Render service. Don't run both on one database for long: both would try to send the reminders.
6. Reset the database password in Neon, so the old account's copy stops working, and update `DATABASE_URL`.

## Releasing a change

Push to `main`, wait for the green check on GitHub, then press Manual Deploy on Render. Each start brings the database's tables up to date first.

## Limits of free hosting

- The site sleeps after 15 quiet minutes and takes about a minute to wake up.
- Reminders and morning summaries are not sent while it sleeps. Render's paid Starter plan keeps it awake.
- Neon's free plan holds 1 GB.
