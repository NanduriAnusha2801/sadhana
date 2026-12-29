// Vercel's build. Only production deployments migrate the database, so a
// preview built from an unfinished branch can never alter real practice data.
import { execSync } from "node:child_process";

const run = (command) => execSync(command, { stdio: "inherit" });
if (process.env.VERCEL_ENV === "production") {
  const missing = ["DATABASE_URL", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "CRON_SECRET", "APP_PASSCODE"].filter((k) => !process.env[k]);
  if (missing.length) {
    console.error(`Add these environment variables in Vercel, then redeploy: ${missing.join(", ")}`);
    process.exit(1);
  }
}
run("npx prisma generate");
if (process.env.VERCEL_ENV === "production") run("npx prisma migrate deploy");
run("npx next build");
