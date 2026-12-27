#!/bin/sh
# Starts the live site: brings the database up to date, makes the first Admin if it's empty, then runs the app.
set -e
# The site's own address. Render gives it; set NEXTAUTH_URL only when the site has its own domain.
export NEXTAUTH_URL="${NEXTAUTH_URL:-$RENDER_EXTERNAL_URL}"
if [ -z "$DATABASE_URL" ]; then echo "DATABASE_URL is not set. Add the Neon address on the Environment page."; exit 1; fi
# Only what's still to do, so waking up is quick.
todo=" $(node scripts/start-check.mjs) "
echo "To do before starting:${todo}"
case "$todo" in *" migrate "*) npx prisma migrate deploy ;; esac
case "$todo" in *" admin "*) npm run first-admin ;; esac
# Made-up people and work to look at 4DX with: add, remove or refresh. See scripts/demo-data.ts.
case "$todo" in *" demo "*) npm run demo-data -- "$DEMO_DATA" || echo "The demo data didn't change. The site starts anyway." ;; esac
cd 4dx-frontend
exec node node_modules/next/dist/bin/next start -p "$PORT"
