import { beforeEach, describe, expect, it } from "vitest";
import { clearRateLimit, formatFreezeTime, isRateLimited, rateLimitKey, recordRateLimitHit } from "./rate-limit";

describe("rate-limit helper", () => {
  beforeEach(async () => {
    await clearRateLimit(rateLimitKey("login-ip", "203.0.113.10"));
    await clearRateLimit(rateLimitKey("login-acct", "user@example.com"));
  });

  it("hashes identifiers into fixed-length keys without raw user input", () => {
    const keyA = rateLimitKey("login-acct", "User@Example.COM");
    const keyB = rateLimitKey("login-acct", "  user@example.com ");
    expect(keyA).toBe(keyB);
    expect(keyA).toMatch(/^rl:login-acct:[a-f0-9]{24}$/);
  });

  it("tracks attempts, reports remaining, and blocks after exceeding limit", async () => {
    const key = rateLimitKey("login-acct", "user@example.com");
    expect((await isRateLimited(key, 3)).limited).toBe(false);

    const r1 = await recordRateLimitHit(key, 3, 900);
    expect(r1.limited).toBe(false);
    expect(r1.remaining).toBe(2);

    const r2 = await recordRateLimitHit(key, 3, 900);
    expect(r2.limited).toBe(false);
    expect(r2.remaining).toBe(1);

    const r3 = await recordRateLimitHit(key, 3, 900);
    expect(r3.limited).toBe(false);
    expect(r3.remaining).toBe(0);
    const check = await isRateLimited(key, 3);
    expect(check.limited).toBe(true);
    expect(check.retryAfterSeconds).toBeGreaterThan(0);

    const r4 = await recordRateLimitHit(key, 3, 900);
    expect(r4.limited).toBe(true);
    expect(r4.remaining).toBe(0);
    expect(r4.retryAfterSeconds).toBeGreaterThan(0);

    await clearRateLimit(key);
    expect((await isRateLimited(key, 3)).limited).toBe(false);
  });

  it("formats freeze time cleanly", () => {
    expect(formatFreezeTime(45)).toBe("45 seconds");
    expect(formatFreezeTime(900)).toBe("15 minutes");
    expect(formatFreezeTime(895)).toBe("14 minutes 55 seconds");
    expect(formatFreezeTime(3660)).toBe("1 hour 1 minute");
  });
});
