/**
 * Demo data for local development. Refuses to run against a database that
 * already has organizations unless SEED_FORCE=1.
 *
 *   npx prisma db seed       (everyone's password: password123)
 */
import "dotenv/config";
import { PrismaClient, type TaskStatus } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";

const databaseUrl = new URL(process.env.DATABASE_URL!);
databaseUrl.searchParams.set("uselibpqcompat", "true");
const db = new PrismaClient({ adapter: new PrismaPg(databaseUrl.toString()) });

const DAY = 86400000;

async function main() {
  if ((await db.organization.count()) > 0 && process.env.SEED_FORCE !== "1") {
    console.log("Database already has data; skipping seed (set SEED_FORCE=1 to add the demo org anyway).");
    return;
  }

  const passwordHash = await bcrypt.hash("password123", 12);
  const org = await db.organization.create({
    data: {
      name: "Acme Nigeria",
      slug: `acme-${Date.now().toString(36)}`,
      timezone: "Africa/Lagos",
      meetingDay: 1,
      meetingTime: "08:30",
      meetingLink: "https://meet.google.com/abc-defg-hij",
    },
  });

  const people: Record<string, string> = {};
  const person = async (key: string, name: string, role: "ADMIN" | "MD" | "MD_ASSISTANT" | "MEMBER") => {
    const user = await db.user.create({
      data: {
        name,
        email: `${key.toLowerCase()}@acme.test`,
        passwordHash,
        orgMemberships: { create: { orgId: org.id, role } },
      },
    });
    people[key] = user.id;
  };
  await person("admin", "Ada Admin", "ADMIN");
  await person("md", "Musa Danjuma", "MD");
  await person("assistant", "Ifeoma Okafor", "MD_ASSISTANT");
  await person("salesLead", "Tunde Bakare", "MEMBER");
  await person("salesDeputy", "Chioma Eze", "MEMBER");
  await person("amaka", "Amaka Obi", "MEMBER");
  await person("bola", "Bola Ade", "MEMBER");
  await person("csLead", "Kemi Lawal", "MEMBER");
  await person("csDeputy", "Yusuf Bello", "MEMBER");
  await person("ngozi", "Ngozi Nwosu", "MEMBER");

  const team = async (name: string, slug: string, lead: string, deputy: string, members: string[]) =>
    db.team.create({
      data: {
        name,
        slug: `${slug}-${org.slug}`,
        orgId: org.id,
        meetingDay: 1,
        meetingTime: "10:00",
        meetingLink: "https://meet.google.com/xyz-team-call",
        members: {
          create: [
            { userId: people[lead], role: "LEAD" },
            { userId: people[deputy], role: "DEPUTY" },
            ...members.map((m) => ({ userId: people[m], role: "MEMBER" as const })),
          ],
        },
      },
    });
  const sales = await team("Sales", "sales", "salesLead", "salesDeputy", ["amaka", "bola"]);
  const cs = await team("Customer Success", "cs", "csLead", "csDeputy", ["ngozi"]);

  const now = Date.now();
  const orgWig = await db.wIG.create({
    data: {
      orgId: org.id,
      title: "Grow active corporate clients",
      fromValue: 40,
      toValue: 70,
      currentValue: 46,
      unit: "clients",
      deadline: new Date(now + 200 * DAY),
      createdAt: new Date(now - 60 * DAY),
      createdByUserId: people.md,
      source: "TEAM_GOALS",
      leadMeasures: {
        create: [
          { name: "Product demos delivered", unit: "demos", target: 12, targetType: "TOTAL" },
          { name: "Client check-in visits", unit: "visits", target: 8, targetType: "TOTAL" },
        ],
      },
    },
    include: { leadMeasures: true },
  });
  const [orgDemos, orgVisits] = orgWig.leadMeasures;

  const salesWig = await db.wIG.create({
    data: {
      orgId: org.id,
      teamId: sales.id,
      parentWigId: orgWig.id,
      title: "Sign new corporate clients",
      fromValue: 0,
      toValue: 20,
      currentValue: 3,
      unit: "clients",
      deadline: new Date(now + 200 * DAY),
      createdAt: new Date(now - 60 * DAY),
      createdByUserId: people.salesLead,
      source: "TASKS",
      leadMeasures: {
        create: [
          { name: "Product demos", unit: "demos", target: 3, targetType: "PER_PERSON", parentLeadMeasureId: orgDemos.id },
          { name: "Prospect calls", unit: "calls", target: 15, targetType: "PER_PERSON" },
        ],
      },
    },
    include: { leadMeasures: true },
  });
  const [salesDemos, salesCalls] = salesWig.leadMeasures;

  const csWig = await db.wIG.create({
    data: {
      orgId: org.id,
      teamId: cs.id,
      parentWigId: orgWig.id,
      title: "Raise client retention",
      fromValue: 85,
      toValue: 95,
      currentValue: 88,
      unit: "%",
      deadline: new Date(now + 200 * DAY),
      createdAt: new Date(now - 60 * DAY),
      createdByUserId: people.csLead,
      leadMeasures: {
        create: [{ name: "Client check-ins", unit: "visits", target: 4, targetType: "PER_PERSON", parentLeadMeasureId: orgVisits.id }],
      },
    },
    include: { leadMeasures: true },
  });
  const [csVisits] = csWig.leadMeasures;

  const task = (
    title: string,
    assignee: string,
    creator: string,
    extra: { status?: TaskStatus; leadMeasureId?: string; countValue?: number; deadlineDays?: number; description?: string; parentTaskId?: string } = {},
  ) =>
    db.task.create({
      data: {
        orgId: org.id,
        title,
        description: extra.description,
        assigneeId: people[assignee],
        createdById: people[creator],
        status: extra.status ?? "TODO",
        leadMeasureId: extra.leadMeasureId,
        countValue: extra.countValue ?? 1,
        parentTaskId: extra.parentTaskId,
        deadline: extra.deadlineDays === undefined ? null : new Date(now + extra.deadlineDays * DAY),
        completedAt: extra.status === "DONE" ? new Date(now - 60000) : null,
      },
    });

  const deck = await task("Prepare corporate pricing deck", "salesLead", "md", {
    description: "One deck we can use in every corporate demo: tiers, volume discounts, payment terms.",
    deadlineDays: 5,
    status: "IN_PROGRESS",
  });
  await task("Draft pricing tiers", "salesDeputy", "salesLead", { parentTaskId: deck.id, deadlineDays: 2, status: "DONE" });
  await task("Design the slides", "amaka", "salesLead", { parentTaskId: deck.id, deadlineDays: 4 });

  await task("Demo for Dangote Group", "amaka", "salesLead", { leadMeasureId: salesDemos.id, status: "DONE" });
  await task("Demo for MTN Business", "amaka", "salesLead", { leadMeasureId: salesDemos.id, deadlineDays: 2 });
  await task("Call the 5 trade fair leads", "bola", "salesLead", {
    leadMeasureId: salesCalls.id,
    countValue: 5,
    deadlineDays: 1,
    description: "Numbers are in the shared sheet. Ask for a demo slot next week.",
  });
  await task("Logged 8 calls", "bola", "bola", { leadMeasureId: salesCalls.id, countValue: 8, status: "DONE" });
  const blocked = await task("Send proposal to Access Bank", "bola", "salesLead", { status: "BLOCKED", deadlineDays: -1 });
  await db.helpRequest.create({
    data: {
      taskId: blocked.id,
      requesterId: people.bola,
      helperId: people.ngozi,
      message: "I need the latest client case studies from CS to finish this proposal.",
    },
  });
  await task("Update my CRM notes", "bola", "bola", { deadlineDays: 3 });
  await task("Quarterly visit: Zenith", "ngozi", "csLead", { leadMeasureId: csVisits.id, status: "DONE" });
  await task("Quarterly visit: Flutterwave", "ngozi", "csLead", { leadMeasureId: csVisits.id, deadlineDays: 2 });
  await task("Share onboarding checklist with Sales", "ngozi", "salesLead", { status: "AWAITING_APPROVAL" });
  await task("Review Q3 churn report", "csLead", "md", { deadlineDays: 4 });

  console.log(`Seeded org "${org.name}". Sign in as md@, admin@, saleslead@, salesdeputy@, amaka@, bola@, cslead@ …@acme.test / password123`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
