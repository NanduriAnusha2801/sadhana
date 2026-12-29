import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { proxy } from "@/proxy";
import { newPasscode } from "@/lib/schemas";
import { checkAccess, endSession, removePasscode, setAutoLock, setPasscode, touchSession, unlock } from "@/server/auth";
import { db } from "@/server/db";
import { getSnapshot } from "@/server/snapshot";
import { newUser } from "./helpers";

const PIN = "482915";
const KEY = "recovery-key-for-tests";
const T0 = new Date("2026-01-01T06:00:00Z");
const after = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);
const address = () => randomUUID();
const enter = (passcode: string, recovery = false) => ({ passcode, recovery });

afterEach(() => vi.unstubAllEnvs());

async function secured() {
  const userId = await newUser();
  const token = await setPasscode(userId, { next: PIN }, null, address(), T0);
  return { userId, token };
}
const sessionOf = async (userId: string, token: string, now = T0) => {
  const access = await checkAccess(userId, token, now);
  return access.ok ? access.session : null;
};

describe("creating a passcode", () => {
  it("opens freely before one is set, then needs it", async () => {
    const userId = await newUser();
    expect((await checkAccess(userId, null)).ok).toBe(true);
    const token = await setPasscode(userId, { next: PIN }, null, address(), T0);
    expect(await checkAccess(userId, null, T0)).toEqual({ ok: false, mode: "passcode", numeric: true });
    expect((await checkAccess(userId, "forged", T0)).ok).toBe(false);
    expect((await checkAccess(userId, token, T0)).ok).toBe(true);
  });

  it("stores only a salted hash, never the passcode or the cookie, and never returns them", async () => {
    const [one, two] = [await secured(), await secured()];
    const rows = await db().appSecurity.findMany({ where: { userId: { in: [one.userId, two.userId] } } });
    expect(rows.every((r) => /^scrypt\$32768\$8\$1\$/.test(r.passcodeHash!) && !r.passcodeHash!.includes(PIN))).toBe(true);
    expect(rows[0].passcodeHash).not.toBe(rows[1].passcodeHash);
    expect(await db().appSession.findUnique({ where: { tokenHash: one.token } })).toBeNull();
    expect(JSON.stringify(await getSnapshot(one.userId))).not.toMatch(/scrypt|passcodeHash|tokenHash/);
  });

  it("refuses weak choices", () => {
    for (const weak of ["12345", "123456", "987654", "000000", "short", "aaaaaaaaaa"]) expect(newPasscode.safeParse(weak).success).toBe(false);
    for (const good of [PIN, "om namah shivaya", "గాయత్రీ మంత్రం"]) expect(newPasscode.safeParse(good).success).toBe(true);
  });
});

describe("unlocking", () => {
  it("rejects a wrong passcode and accepts the right one", async () => {
    const { userId } = await secured();
    await expect(unlock(userId, enter("111222"), address(), T0)).rejects.toThrow("isn't right");
    expect((await checkAccess(userId, await unlock(userId, enter(PIN), address(), T0), T0)).ok).toBe(true);
  });

  it("locks an address out after repeated failures, even for the right passcode", async () => {
    const { userId } = await secured();
    const from = address();
    for (let i = 0; i < 5; i++) await expect(unlock(userId, enter("111222"), from, T0)).rejects.toThrow("isn't right");
    await expect(unlock(userId, enter(PIN), from, T0)).rejects.toMatchObject({ status: 429 });
    await expect(unlock(userId, enter(PIN), address(), T0)).resolves.toBeTruthy();
    await expect(unlock(userId, enter(PIN), from, after(2))).resolves.toBeTruthy();
  });

  it("can't be raced by guessing in parallel", async () => {
    const { userId } = await secured();
    const from = address();
    const tries = await Promise.allSettled(Array.from({ length: 20 }, () => unlock(userId, enter("111222"), from, T0)));
    const checked = tries.filter((t) => t.status === "rejected" && t.reason.status === 403);
    expect(checked).toHaveLength(5);
  });

  it("ends a session on request", async () => {
    const { userId, token } = await secured();
    await endSession(token);
    expect((await checkAccess(userId, token, T0)).ok).toBe(false);
  });
});

describe("changing the passcode", () => {
  it("needs the current one, keeps this device in and signs others out", async () => {
    const { userId, token } = await secured();
    const phone = await unlock(userId, enter(PIN), address(), T0);
    const session = await sessionOf(userId, token);
    await expect(setPasscode(userId, { current: "111222", next: "739164" }, session, address(), T0)).rejects.toThrow("current passcode isn't right");
    await expect(setPasscode(userId, { next: "739164" }, session, address(), T0)).rejects.toThrow("Enter your current passcode");
    const fresh = await setPasscode(userId, { current: PIN, next: "739164" }, session, address(), T0);
    expect((await checkAccess(userId, fresh, T0)).ok).toBe(true);
    expect((await checkAccess(userId, phone, T0)).ok).toBe(false);
    await expect(unlock(userId, enter(PIN), address(), T0)).rejects.toThrow("isn't right");
    await expect(unlock(userId, enter("739164"), address(), T0)).resolves.toBeTruthy();
  });

  it("turns off only with the current passcode", async () => {
    const { userId, token } = await secured();
    const session = await sessionOf(userId, token);
    await expect(removePasscode(userId, "111222", session, address(), T0)).rejects.toThrow("isn't right");
    await expect(removePasscode(userId, undefined, session, address(), T0)).rejects.toThrow("Enter your current passcode");
    await removePasscode(userId, PIN, session, address(), T0);
    expect((await checkAccess(userId, null, T0)).ok).toBe(true);
  });
});

describe("recovery key", () => {
  it("opens the app before a passcode exists, and after one is forgotten", async () => {
    vi.stubEnv("APP_PASSCODE", KEY);
    const userId = await newUser();
    expect(await checkAccess(userId, null, T0)).toMatchObject({ ok: false, mode: "recovery" });
    await expect(unlock(userId, enter("wrong"), address(), T0)).rejects.toThrow("recovery key isn't right");
    const first = await unlock(userId, enter(KEY), address(), T0);
    await setPasscode(userId, { next: PIN }, await sessionOf(userId, first), address(), T0);
    // The key isn't a second passcode: it only works where recovery is asked for.
    await expect(unlock(userId, enter(KEY), address(), T0)).rejects.toThrow("passcode isn't right");
    const recovered = await unlock(userId, enter(KEY, true), address(), T0);
    const session = await sessionOf(userId, recovered);
    expect(session!.viaRecovery).toBe(true);
    const fresh = await setPasscode(userId, { next: "739164" }, session, address(), T0);
    expect((await sessionOf(userId, fresh))!.viaRecovery).toBe(false);
  });

  it("still guards new devices once the passcode is turned off", async () => {
    vi.stubEnv("APP_PASSCODE", KEY);
    const { userId, token } = await secured();
    await removePasscode(userId, PIN, await sessionOf(userId, token), address(), T0);
    expect((await checkAccess(userId, token, T0)).ok).toBe(true);
    expect((await checkAccess(userId, null, T0)).ok).toBe(false);
  });

  it("is required on Vercel: without one nothing is served", () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("APP_PASSCODE", "");
    expect(proxy().status).toBe(503);
    vi.stubEnv("APP_PASSCODE", KEY);
    expect(proxy().status).toBe(200);
  });
});

describe("auto-lock and expiry", () => {
  it("locks after inactivity, and activity postpones it", async () => {
    const { userId, token } = await secured();
    await setAutoLock(userId, 5);
    expect((await checkAccess(userId, token, after(4))).ok).toBe(true);
    await touchSession(await sessionOf(userId, token, after(4)), after(4));
    expect((await checkAccess(userId, token, after(8))).ok).toBe(true);
    expect((await checkAccess(userId, token, after(9))).ok).toBe(false);
    // Locked means signed out, not merely hidden.
    expect((await checkAccess(userId, token, after(5))).ok).toBe(false);
  });

  it("expires an unused session after 180 days", async () => {
    const { userId, token } = await secured();
    expect((await checkAccess(userId, token, after(179 * 1440))).ok).toBe(true);
    expect((await checkAccess(userId, token, after(180 * 1440))).ok).toBe(false);
  });

  it("needs a passcode first", async () => {
    await expect(setAutoLock(await newUser(), 5)).rejects.toThrow("Set a passcode");
  });
});
