import { randomBytes } from "node:crypto";
import type { AppSecurity, AppSession } from "@/generated/prisma/client";
import type { SecurityState } from "@/lib/types";
import { db, type Tx } from "./db";
import { AppError } from "./errors";
import { hashPasscode, safeEqual, sha256, verifyPasscode } from "./passcode";

/**
 * Who gets in:
 * - A passcode set in the app is needed once one exists.
 * - APP_PASSCODE is the recovery key: it opens the app before a passcode is
 *   set, and after one is forgotten.
 * - With neither (local development only; see proxy.ts) the app is open.
 */
export const recoveryKey = () => process.env.APP_PASSCODE || null;

const SESSION_DAYS = 180;
const DAY = 86_400_000;
const MINUTE = 60_000;

/** The one person using this app. For accounts, resolve the user here. */
const LOCAL_USER_KEY = "local";

export async function appUserId(): Promise<string> {
  const key = LOCAL_USER_KEY;
  const found = await db().user.findUnique({ where: { key }, select: { id: true } });
  if (found) return found.id;
  // skipDuplicates: two first-ever requests may race here.
  await db().user.createMany({ data: [{ key }], skipDuplicates: true });
  return (await db().user.findUniqueOrThrow({ where: { key }, select: { id: true } })).id;
}

export type Access = { ok: true; session: AppSession | null } | { ok: false; mode: "passcode" | "recovery"; numeric: boolean };

/** Decides access for a session cookie. Expired and idle sessions are removed. */
export async function checkAccess(userId: string, token: string | null, now = new Date()): Promise<Access> {
  const [security, session] = await Promise.all([
    db().appSecurity.findUnique({ where: { userId } }),
    token ? db().appSession.findUnique({ where: { tokenHash: sha256(token) } }) : null,
  ]);
  if (!security?.passcodeHash && !recoveryKey()) return { ok: true, session };
  if (session && session.userId === userId) {
    if (isLive(session, security, now)) return { ok: true, session };
    await db().appSession.deleteMany({ where: { tokenHash: session.tokenHash } });
  }
  return { ok: false, mode: security?.passcodeHash ? "passcode" : "recovery", numeric: security?.numeric ?? false };
}

function isLive(session: AppSession, security: AppSecurity | null, now: Date) {
  if (session.expiresAt <= now) return false;
  if (!security?.passcodeHash || !security.autoLockMinutes) return true;
  return now.getTime() - session.lastActiveAt.getTime() < security.autoLockMinutes * MINUTE;
}

async function createSession(tx: Tx, userId: string, viaRecovery: boolean, now: Date) {
  const token = randomBytes(32).toString("base64url");
  await tx.appSession.deleteMany({ where: { userId, expiresAt: { lte: now } } });
  await tx.appSession.create({
    data: { tokenHash: sha256(token), userId, viaRecovery, lastActiveAt: now, expiresAt: new Date(now.getTime() + SESSION_DAYS * DAY) },
  });
  return token;
}

// ---- Attempt limits ---------------------------------------------------------

/** Wait after the nth failure in a row from one address, in minutes. */
const LOCKOUT = [0, 0, 0, 0, 1, 5, 15, 60];
/** Failures a day from everywhere before the passcode is refused outright. */
const GLOBAL_LIMIT = 100;

/**
 * Counts the attempt as failed before checking it, behind a row lock, so a
 * burst of parallel guesses can't all slip in under the limit.
 */
async function startAttempt(key: string, waitFor: (failures: number) => number, now: Date) {
  const lockedUntil = await db().$transaction(async (tx) => {
    await tx.authThrottle.createMany({ data: [{ key, lastFailure: now }], skipDuplicates: true });
    await tx.$queryRaw`SELECT "key" FROM "AuthThrottle" WHERE "key" = ${key} FOR UPDATE`;
    const row = await tx.authThrottle.findUniqueOrThrow({ where: { key } });
    if (row.lockedUntil && row.lockedUntil > now) return row.lockedUntil;
    const failures = (now.getTime() - row.lastFailure.getTime() > DAY ? 0 : row.failures) + 1;
    const wait = waitFor(failures);
    await tx.authThrottle.update({
      where: { key },
      data: { failures, lastFailure: now, lockedUntil: wait ? new Date(now.getTime() + wait * MINUTE) : null },
    });
    return null;
  });
  if (!lockedUntil) return;
  const minutes = Math.ceil((lockedUntil.getTime() - now.getTime()) / MINUTE);
  throw new AppError(`Too many attempts. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`, 429);
}

async function guarded(address: string, countsGlobally: boolean, now: Date, check: () => Promise<boolean>) {
  const local = `address:${sha256(address)}`;
  await startAttempt(local, (n) => LOCKOUT[Math.min(n, LOCKOUT.length) - 1], now);
  if (countsGlobally) await startAttempt("everyone", (n) => (n >= GLOBAL_LIMIT ? 60 : 0), now);
  if (!(await check())) return false;
  await db().authThrottle.deleteMany({ where: { key: local } });
  if (countsGlobally)
    await db().authThrottle.updateMany({ where: { key: "everyone", failures: { gt: 0 } }, data: { failures: { decrement: 1 }, lockedUntil: null } });
  return true;
}

// ---- Actions ----------------------------------------------------------------

/** Signs a device in. Returns the token for its cookie. */
export async function unlock(
  userId: string,
  input: { passcode: string; recovery: boolean },
  address: string,
  now = new Date(),
): Promise<string> {
  const security = await db().appSecurity.findUnique({ where: { userId } });
  const key = recoveryKey();
  const useRecovery = input.recovery || !security?.passcodeHash;
  if (useRecovery && !key) throw new AppError("No recovery key is set on the server. See the README to reset the passcode.", 400);
  // The recovery key is long and random, so strangers' guesses at the
  // passcode can't lock its holder out.
  const ok = await guarded(address, !useRecovery, now, async () =>
    useRecovery ? safeEqual(input.passcode.trim(), key!) : verifyPasscode(input.passcode, security!.passcodeHash!),
  );
  if (!ok) throw new AppError(useRecovery ? "That recovery key isn't right." : "That passcode isn't right.", 403);
  return createSession(db(), userId, useRecovery, now);
}

async function confirmCurrent(userId: string, current: string | undefined, session: AppSession | null, address: string, now: Date) {
  const security = await db().appSecurity.findUnique({ where: { userId } });
  if (!security?.passcodeHash || session?.viaRecovery) return;
  if (!current) throw new AppError("Enter your current passcode.", 422);
  const hash = security.passcodeHash;
  if (!(await guarded(address, true, now, () => verifyPasscode(current, hash)))) throw new AppError("Your current passcode isn't right.", 403);
}

/** Creates or changes the passcode and signs every other device out. */
export async function setPasscode(
  userId: string,
  input: { current?: string; next: string },
  session: AppSession | null,
  address: string,
  now = new Date(),
): Promise<string> {
  await confirmCurrent(userId, input.current, session, address, now);
  const data = { passcodeHash: await hashPasscode(input.next), numeric: /^\d+$/.test(input.next) };
  return db().$transaction(async (tx) => {
    await tx.appSecurity.upsert({ where: { userId }, create: { userId, ...data }, update: data });
    await tx.appSession.deleteMany({ where: { userId } });
    return createSession(tx, userId, false, now);
  });
}

/** Turns the passcode off. Signed-in devices stay signed in. */
export async function removePasscode(userId: string, current: string | undefined, session: AppSession | null, address: string, now = new Date()) {
  await confirmCurrent(userId, current, session, address, now);
  await db().appSecurity.updateMany({ where: { userId }, data: { passcodeHash: null, numeric: false, autoLockMinutes: null } });
}

export async function setAutoLock(userId: string, autoLockMinutes: number | null) {
  const { count } = await db().appSecurity.updateMany({ where: { userId, passcodeHash: { not: null } }, data: { autoLockMinutes } });
  if (!count) throw new AppError("Set a passcode before turning on auto-lock.", 409);
}

/** The person is using the app: restarts the inactivity countdown. */
export async function touchSession(session: AppSession | null, now = new Date()) {
  if (!session) return;
  await db().appSession.updateMany({
    where: { tokenHash: session.tokenHash },
    data: { lastActiveAt: now, expiresAt: new Date(now.getTime() + SESSION_DAYS * DAY) },
  });
}

export async function endSession(token: string | null) {
  if (token) await db().appSession.deleteMany({ where: { tokenHash: sha256(token) } });
}

export async function securityState(userId: string, session: AppSession | null | undefined, tx: Tx = db()): Promise<SecurityState> {
  const security = await tx.appSecurity.findUnique({ where: { userId } });
  return {
    passcodeSet: Boolean(security?.passcodeHash),
    numeric: security?.numeric ?? false,
    autoLockMinutes: security?.autoLockMinutes ?? null,
    recoveryAvailable: recoveryKey() !== null,
    viaRecovery: session === undefined ? null : Boolean(session?.viaRecovery && security?.passcodeHash),
  };
}
