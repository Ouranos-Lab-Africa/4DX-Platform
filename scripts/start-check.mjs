/**
 * The free site wakes up many times a day, and by then the database is nearly always up to date.
 * Finding that out the long way took 25 seconds of every wake-up. This asks the database once and
 * prints only what's still to do: "migrate", "admin", "demo". If it can't tell, it prints them all.
 */
import { readdirSync } from "node:fs";
import pg from "pg";

const wanted = process.env.DEMO_DATA?.trim();
const all = ["migrate", "admin", ...(wanted ? ["demo"] : [])];

async function check() {
  const url = new URL(process.env.DATABASE_URL);
  url.searchParams.set("uselibpqcompat", "true");
  const client = new pg.Client({ connectionString: url.toString(), connectionTimeoutMillis: 15_000 });
  await client.connect();
  try {
    const { rows } = await client.query(`select migration_name as name from _prisma_migrations where finished_at is not null and rolled_back_at is null`);
    const done = new Set(rows.map((r) => r.name));
    const here = readdirSync(new URL("../prisma/migrations", import.meta.url), { withFileTypes: true }).filter((d) => d.isDirectory());
    // New tables or columns may be needed by the other two, so they're looked at again after it.
    if (here.some((d) => !done.has(d.name))) return all;

    const { rows: [now] } = await client.query(`select exists(select 1 from "Organization") as company, exists(select 1 from "User" where id like 'demo-%') as demo`);
    const demo = wanted === "add" ? !now.demo : wanted === "remove" ? now.demo : Boolean(wanted);
    return [...(now.company ? [] : ["admin"]), ...(demo ? ["demo"] : [])];
  } finally {
    await client.end();
  }
}

console.log((await check().catch((error) => (console.error("[start]", error.message), all))).join(" "));
