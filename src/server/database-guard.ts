const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Prisma commands that never open a database. */
const OFFLINE = new Set(["generate", "validate", "format", "version"]);

type Env = Record<string, string | undefined>;

function hostOf(url: string) {
  try {
    const u = new URL(url);
    // Postgres lets ?host= replace the host in the address.
    return u.searchParams.get("host") ?? (u.port ? `${u.hostname}:${u.port}` : u.hostname);
  } catch {
    return "an address that can't be read";
  }
}

export function isLocalDatabase(url: string) {
  try {
    const u = new URL(url);
    return LOCAL.has(u.hostname) && !u.searchParams.has("host") && !u.searchParams.has("hostaddr");
  } catch {
    return false;
  }
}

/** Vercel's own production build is the one place that may migrate Neon. */
const isProductionBuild = (env: Env) => env.VERCEL === "1" && env.VERCEL_ENV === "production";

/**
 * Stops Prisma commands from reaching anything but a database on this
 * computer. There is deliberately no switch to turn this off.
 */
export function guardPrisma(args: string[], url: string, env: Env = process.env) {
  if (OFFLINE.has(args.find((a) => !a.startsWith("-")) ?? "version") || isProductionBuild(env)) return;
  const at = args.findIndex((a) => a === "--url" || a.startsWith("--url="));
  const given = at < 0 ? undefined : args[at].includes("=") ? args[at].slice("--url=".length) : (args[at + 1] ?? "");
  for (const target of given === undefined ? [url] : [url, given])
    if (!isLocalDatabase(target))
      throw new Error(
        `Blocked: "prisma ${args.join(" ").replace(/\S+:\/\/\S+/g, "[address]")}" would run against ${target ? hostOf(target) : "no database"}, not this computer. ` +
          "Production is migrated only by Vercel's production build. For local work, set DATABASE_URL in .env to localhost:54329 and leave DIRECT_URL empty. " +
          "If .env already says that, this terminal has old values: open a new one.",
      );
}

/** `next dev` must never write to the live practice. */
export function guardDevelopment(url: string, env: Env = process.env) {
  if (env.NODE_ENV === "development" && !isLocalDatabase(url))
    throw new Error(`Blocked: the development server would use the database at ${hostOf(url)}. Set DATABASE_URL in .env to localhost:54329, then start it in a new terminal.`);
}
