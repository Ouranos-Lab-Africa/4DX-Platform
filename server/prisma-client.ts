import "dotenv/config";
import { Prisma, PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

function getDatabaseUrl() {
  const url = new URL(process.env.DATABASE_URL!);
  url.searchParams.set("uselibpqcompat", "true");
  return url.toString();
}

// Kept open between page loads: the default closes them after 10 quiet seconds, and opening
// several secure connections again made the next page wait. Neon hangs up after 5 minutes.
const adapter = new PrismaPg({ connectionString: getDatabaseUrl(), idleTimeoutMillis: 4 * 60_000, keepAlive: true });

type PrismaClientOptions = Omit<
  Prisma.PrismaClientOptions,
  "adapter" | "accelerateUrl"
>;

export function createPrismaClient(options?: PrismaClientOptions) {
  return new PrismaClient({
    adapter,
    ...options,
  });
}

export { PrismaClient };
