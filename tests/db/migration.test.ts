import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import pg from "pg";
import { expect, it } from "vitest";

const sql = (part: string) => readFileSync(`prisma/migrations/${readdirSync("prisma/migrations").find((d) => d.endsWith(part))}/migration.sql`, "utf8");

/** Fills the single-journey schema, upgrades it, and checks nothing was lost. */
it("moves existing journeys, counts and reminders to slokas", async () => {
  const name = `migrate_${randomUUID().replaceAll("-", "")}`;
  const admin = new pg.Client(process.env.DATABASE_URL);
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  const url = new URL(process.env.DATABASE_URL!);
  url.pathname = `/${name}`;
  const c = new pg.Client(url.href);
  await c.connect();
  try {
    await c.query(sql("_init"));
    const journey = (id: string, user: string, sloka: string, text: string, status: string) =>
      c.query(`INSERT INTO "Journey"("id","userId","slokaName","slokaText","totalDays","dailyTarget","startDate","status","updatedAt") VALUES($1,$2,$3,$4,45,1000,'2026-01-01',$5::"JourneyStatus",now())`, [id, user, sloka, text, status]);
    await c.query(`INSERT INTO "User"("id","key","updatedAt") VALUES('u','local',now()),('v','other',now())`);
    await c.query(`INSERT INTO "ReminderSettings"("userId","enabled","intervalMinutes","updatedAt") VALUES('u',true,240,now()),('v',false,180,now())`);
    await journey("now", "u", "Gayatri", "Om", "ACTIVE");
    await journey("earlier", "u", "Gayatri", "Om", "ARCHIVED");
    await journey("edited", "u", "Gayatri", "Om bhur", "ARCHIVED");
    await journey("theirs", "v", "Gayatri", "Om", "ACTIVE");
    await c.query(`INSERT INTO "DailyPractice"("id","journeyId","date","count","target","updatedAt") VALUES('d1','now','2026-01-01',350,1000,now()),('d2','earlier','2025-11-01',900,900,now())`);
    await c.query(`INSERT INTO "CountEvent"("id","practiceId","kind","applied","tappedAt") VALUES('e1','d1','ADD',350,now())`);
    await c.query(`INSERT INTO "PushSubscription"("id","userId","endpoint","p256dh","auth") VALUES('p','u','https://x','a','b')`);
    await c.query(`INSERT INTO "ReminderDelivery"("id","userId","date","slot","status") VALUES('r','u','2026-01-01',420,'SENT')`);

    await c.query(sql("_multiple_slokas_and_security"));

    const rows = async (q: string) => (await c.query({ text: q, rowMode: "array" })).rows;
    expect(await rows(`SELECT j."id", s."userId", s."name", s."text", s."status"::text FROM "Journey" j JOIN "Sloka" s ON s."id"=j."slokaId" ORDER BY 1`)).toEqual([
      ["earlier", "u", "Gayatri", "Om", "ACTIVE"],
      ["edited", "u", "Gayatri", "Om bhur", "ARCHIVED"],
      ["now", "u", "Gayatri", "Om", "ACTIVE"],
      ["theirs", "v", "Gayatri", "Om", "ACTIVE"],
    ]);
    expect(await rows(`SELECT count(DISTINCT "slokaId")::int FROM "Journey" WHERE "id" IN ('now','earlier')`)).toEqual([[1]]);
    expect(await rows(`SELECT "id","journeyId","count","target" FROM "DailyPractice" ORDER BY 1`)).toEqual([["d1", "now", 350, 1000], ["d2", "earlier", 900, 900]]);
    expect(await rows(`SELECT (SELECT count(*) FROM "CountEvent")::int, (SELECT count(*) FROM "PushSubscription")::int`)).toEqual([[1, 1]]);
    expect(await rows(`SELECT s."userId", r."enabled", r."intervalMinutes" FROM "SlokaReminder" r JOIN "Sloka" s ON s."id"=r."slokaId" JOIN "Journey" j ON j."slokaId"=s."id" AND j."status"='ACTIVE' ORDER BY 1`)).toEqual([["u", true, 240], ["v", false, 180]]);
    expect(await rows(`SELECT j."id", d."slot" FROM "ReminderDelivery" d JOIN "Journey" j ON j."slokaId"=d."slokaId" AND j."status"='ACTIVE'`)).toEqual([["now", 420]]);
  } finally {
    await c.end();
    await admin.query(`DROP DATABASE ${name}`);
    await admin.end();
  }
});
