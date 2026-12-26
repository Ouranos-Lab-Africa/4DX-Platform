/**
 * Makes the company and its first Admin on a new, empty database. Safe to run on every
 * deploy: once there is a company it does nothing. The Admin adds everyone else in the app.
 *
 * Reads COMPANY_NAME, COMPANY_TIMEZONE, ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD.
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { db } from "../server/db";

async function main() {
  if (await db.organization.count()) return console.log("[first-admin] There is a company already. Nothing to do.");
  const need = (key: string) => {
    const value = process.env[key]?.trim();
    if (!value) throw new Error(`${key} is not set. It's needed to make the first account.`);
    return value;
  };
  const name = need("COMPANY_NAME");
  const email = need("ADMIN_EMAIL").toLowerCase();
  const password = need("ADMIN_PASSWORD");
  if (password.length < 8) throw new Error("ADMIN_PASSWORD needs 8 characters or more.");
  const timezone = process.env.COMPANY_TIMEZONE?.trim() || "Africa/Lagos";
  new Intl.DateTimeFormat("en", { timeZone: timezone }); // throws on a name that isn't a time zone

  await db.organization.create({
    data: {
      name,
      slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "company",
      timezone,
      memberships: { create: { role: "ADMIN", user: { create: { name: need("ADMIN_NAME"), email, passwordHash: await bcrypt.hash(password, 12) } } } },
    },
  });
  console.log(`[first-admin] Made ${name}, with ${email} as Admin.`);
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error("[first-admin] failed:", error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
