import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { guardDevelopment } from "./database-guard";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function create() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set. See .env.example.");
  guardDevelopment(connectionString);
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString, max: 5 }),
    // Generous waits so a sleeping Neon compute can wake up.
    transactionOptions: { maxWait: 10_000, timeout: 15_000 },
  });
}

/** Created on first use so `next build` doesn't need a database. */
export function db(): PrismaClient {
  return (globalForPrisma.prisma ??= create());
}

export type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];
