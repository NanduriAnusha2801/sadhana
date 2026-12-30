import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";
import { guardPrisma } from "./src/server/database-guard";

if (existsSync(".env")) process.loadEnvFile(".env");

// Migrations need a direct (non-pooled) connection on Neon.
const url = process.env.DIRECT_URL || process.env.DATABASE_URL || "";
guardPrisma(process.argv.slice(2), url);

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url },
});
