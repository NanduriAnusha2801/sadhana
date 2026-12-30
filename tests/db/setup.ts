import { execFileSync, execSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { isLocalDatabase } from "../../src/server/database-guard";

const TEMPLATE = resolve(".pgtest/template");

const freePort = () =>
  new Promise<number>((done) => {
    const s = createServer().listen(0, () => {
      const { port } = s.address() as { port: number };
      s.close(() => done(port));
    });
  });

/**
 * A real, throwaway PostgreSQL per run: locking is part of what's tested.
 * Creating a cluster is slow, so a pristine one is made once and copied.
 */
export default async function setup() {
  let url = process.env.TEST_DATABASE_URL;
  if (url && !isLocalDatabase(url)) throw new Error("TEST_DATABASE_URL must be on this computer: the tests write to it.");
  let stop = () => {};
  if (!url) {
    const os = process.platform === "win32" ? "windows" : process.platform;
    const { initdb, pg_ctl } = (await import(`@embedded-postgres/${os}-${process.arch}`)) as Record<string, string>;

    if (!existsSync(TEMPLATE)) {
      const building = `${TEMPLATE}-${process.pid}`;
      mkdirSync(resolve(".pgtest"), { recursive: true });
      execFileSync(initdb, ["-D", building, "-U", "postgres", "--auth=trust", "--encoding=UTF8", "--locale=C"], { stdio: "ignore" });
      renameSync(building, TEMPLATE);
    }
    const work = mkdtempSync(join(tmpdir(), "sadhana-test-"));
    const data = join(work, "data");
    cpSync(TEMPLATE, data, { recursive: true });
    const port = await freePort();
    // fsync is only about surviving power loss, which a throwaway needn't.
    const options = `-p ${port} -c listen_addresses=127.0.0.1 -c fsync=off`;
    execFileSync(pg_ctl, ["start", "-w", "-D", data, "-l", join(work, "log"), "-o", options], { stdio: "ignore" });
    url = `postgresql://postgres@127.0.0.1:${port}/postgres`;
    stop = () => {
      execFileSync(pg_ctl, ["stop", "-w", "-m", "fast", "-D", data], { stdio: "ignore" });
      rmSync(work, { recursive: true, force: true, maxRetries: 5 });
    };
  }
  try {
    execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url }, stdio: "pipe" });
  } catch (error) {
    stop();
    throw error;
  }
  process.env.DATABASE_URL = url;
  return stop;
}
