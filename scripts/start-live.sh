#!/bin/sh
# Starts the live site: brings the database up to date, makes the first Admin if it's empty, then runs the app.
set -e
# The site's own address. Render gives it; set NEXTAUTH_URL only when the site has its own domain.
export NEXTAUTH_URL="${NEXTAUTH_URL:-$RENDER_EXTERNAL_URL}"
if [ -z "$DATABASE_URL" ]; then echo "DATABASE_URL is not set. Add the Neon address on the Environment page."; exit 1; fi
npx prisma migrate deploy
npm run first-admin
# Made-up people and work to look at 4DX with: add, remove or refresh. See scripts/demo-data.ts.
if [ -n "$DEMO_DATA" ]; then npm run demo-data -- "$DEMO_DATA" || echo "The demo data didn't change. The site starts anyway."; fi
exec npm --prefix 4dx-frontend run start -- -p "$PORT"
