import "dotenv/config";
import { defineConfig } from "prisma/config";

// Changes to the tables need the direct address. Neon's is the pooled one without "-pooler".
const directUrl = process.env.DIRECT_URL || process.env.DATABASE_URL?.replace("-pooler.", ".");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: directUrl,
  },
});
