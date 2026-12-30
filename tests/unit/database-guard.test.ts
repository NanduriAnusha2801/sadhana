import { describe, expect, it } from "vitest";
import { guardDevelopment, guardPrisma, isLocalDatabase } from "@/server/database-guard";

const LOCAL = "postgresql://postgres:postgres@localhost:54329/sadhana";
const NEON = "postgresql://owner:hunter2@ep-x-123-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=verify-full";
const run = (command: string, url: string, env = {}) => () => guardPrisma(command.split(" "), url, env);

describe("database guard", () => {
  it("lets local databases through and nothing that only looks local", () => {
    for (const url of [LOCAL, "postgresql://a@127.0.0.1/x", "postgresql://a@[::1]:5432/x"]) expect(isLocalDatabase(url)).toBe(true);
    for (const url of [NEON, "", "nonsense", "postgresql://a@localhost.neon.tech/x", "postgresql://localhost@ep-x.neon.tech/x", "postgresql://a@localhost/x?host=ep-x.neon.tech"])
      expect(isLocalDatabase(url)).toBe(false);
  });

  it("stops every database command aimed at Neon, without printing the password", () => {
    for (const command of ["migrate deploy", "migrate dev", "migrate reset --force", "db push", "db execute --file x.sql", "studio", "--config prisma.config.ts migrate deploy"]) {
      expect(run(command, NEON)).toThrow(/Blocked.*neon\.tech/);
      expect(run(command, LOCAL)).not.toThrow();
    }
    expect(run(`db push --url ${NEON}`, LOCAL)).toThrow("Blocked");
    expect(run(`db push --url=${NEON}`, LOCAL)).toThrow("Blocked");
    expect(run(`db push --url ${NEON}`, LOCAL)).not.toThrow(/hunter2/);
    expect(run("migrate deploy", "")).toThrow("Blocked");
  });

  it("allows only Vercel's production build to migrate Neon", () => {
    expect(run("migrate deploy", NEON, { VERCEL: "1", VERCEL_ENV: "production" })).not.toThrow();
    expect(run("migrate deploy", NEON, { VERCEL: "1", VERCEL_ENV: "preview" })).toThrow("Blocked");
    expect(run("migrate deploy", NEON, { VERCEL_ENV: "production" })).toThrow("Blocked");
    expect(run("generate", NEON)).not.toThrow();
  });

  it("keeps the development server off Neon, but not the deployed app", () => {
    expect(() => guardDevelopment(NEON, { NODE_ENV: "development" })).toThrow("Blocked");
    expect(() => guardDevelopment(LOCAL, { NODE_ENV: "development" })).not.toThrow();
    expect(() => guardDevelopment(NEON, { NODE_ENV: "production" })).not.toThrow();
  });
});
