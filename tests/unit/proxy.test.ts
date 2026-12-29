import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { proxy } from "@/proxy";
import { UNLOCK_COOKIE, unlockToken } from "@/server/passcode";

const visit = (path: string, cookie?: string) =>
  proxy(new NextRequest(`https://app.test${path}`, { headers: cookie ? { cookie: `${UNLOCK_COOKIE}=${cookie}` } : {} }));

afterEach(() => vi.unstubAllEnvs());

describe("passcode lock", () => {
  it("serves nothing on Vercel when no passcode is set", () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("APP_PASSCODE", "");
    expect(visit("/").status).toBe(503);
    expect(visit("/api/today").status).toBe(503);
  });
  it("needs the right cookie once a passcode is set", () => {
    vi.stubEnv("APP_PASSCODE", "secret");
    expect(visit("/api/today").status).toBe(401);
    expect(visit("/", "forged").headers.get("location")).toBe("https://app.test/unlock");
    expect(visit("/", unlockToken()).status).toBe(200);
  });
});
