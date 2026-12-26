# 4DX Platform

A tool for running *The 4 Disciplines of Execution*: company and team goals (WIGs), the lead measures that drive them, tasks that move the lead measures, a weekly team meeting, and a scoreboard that shows who is on track. The full product rules are in [docs/PRODUCT_SPEC.md](docs/PRODUCT_SPEC.md).

## Layout

| Path | What it is |
| --- | --- |
| `server/` | The backend: tRPC routers, permissions (`access.ts`), scoreboard maths, time and meeting helpers, notifications |
| `prisma/` | Database schema, migrations and demo seed |
| `app/` (root) | Backend Next.js app: `/api/trpc`, `/api/auth`, REST `/api/v1`. Deployed to Render from `main` |
| `4dx-frontend/` | The web app people use. A separate Next.js app that imports `../server` directly |
| `scripts/meeting-reminders.ts` | Cron job: reminds people 15 minutes before their weekly meeting |
| `tests/` | Unit tests for permissions and time maths |

## Run it locally

You need Node 22, pnpm, npm and Postgres.

1. Create a database, then put the same settings in both `.env` (repo root) and `4dx-frontend/.env`:

   ```
   DATABASE_URL=postgresql://postgres:postgres@localhost:5432/fourdx
   DIRECT_URL=postgresql://postgres:postgres@localhost:5432/fourdx
   NEXTAUTH_SECRET=any-long-random-string
   NEXTAUTH_URL=http://localhost:3000
   ```

   Optional: `RESEND_API_KEY` to send emails, and `NEXT_PUBLIC_APP_URL` for links in emails.

2. Install and set up the database:

   ```bash
   pnpm install
   pnpm prisma migrate deploy
   pnpm db:seed          # demo company "Acme Nigeria"
   ```

3. Start the web app:

   ```bash
   cd 4dx-frontend
   npm install
   npm run dev           # http://localhost:3000
   ```

### Demo logins

Everyone's password is `password123`.

| Email | Role |
| --- | --- |
| `md@acme.test` | MD: sets company goals, can assign to anyone |
| `assistant@acme.test` | MD Assistant |
| `admin@acme.test` | Admin: people, teams, settings |
| `saleslead@acme.test` | Team Lead, Sales |
| `salesdeputy@acme.test` | Deputy, Sales |
| `amaka@acme.test`, `bola@acme.test` | Members, Sales |
| `cslead@acme.test`, `csdeputy@acme.test`, `ngozi@acme.test` | Customer Success |

## Checks

```bash
pnpm test                 # unit tests
npx tsc --noEmit          # types (root)
cd 4dx-frontend && npx tsc --noEmit && npm run lint && npm run build
```

## Deploying

`render.yaml` describes the live setup on free hosting: one Render web service (`4dx-app`) built from the `launch` branch, and a Neon Postgres database. Each start runs the migrations, then `npm run first-admin`, which makes the company and its first Admin if the database is empty.

Don't use the first 4DX's database. Its history went a different way, and the migration here stops as soon as it meets it.
