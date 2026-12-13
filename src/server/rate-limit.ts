import { createHash } from "node:crypto";
import { cache } from "../lib/cache";

export interface RateLimitResult {
  limited: boolean;
  count: number;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Produces a fixed-length, injection-safe cache key for rate limiting.
 * Hashing user-supplied identifiers (emails, phones, IPs) prevents key collisions
 * or delimiter injection in Redis/memory stores.
 */
export function rateLimitKey(scope: string, identifier: string): string {
  const digest = createHash("sha256").update(identifier.trim().toLowerCase()).digest("hex").slice(0, 24);
  return `rl:${scope}:${digest}`;
}

/** Checks whether a counter has already reached `limit` without incrementing it. */
export async function isRateLimited(
  key: string,
  limit: number,
): Promise<{ limited: boolean; count: number; retryAfterSeconds: number }> {
  const count = (await cache.get<number>(key)) ?? 0;
  if (count < limit) return { limited: false, count, retryAfterSeconds: 0 };
  const retryAfterSeconds = await cache.ttl(key);
  return { limited: true, count, retryAfterSeconds };
}

/** Increments a sliding/fixed window counter and returns whether `limit` was exceeded. */
export async function recordRateLimitHit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  const count = await cache.increment(key, windowSeconds);
  const remaining = Math.max(0, limit - count);
  const retryAfterSeconds = count >= limit ? (await cache.ttl(key)) || windowSeconds : 0;
  return {
    limited: count > limit,
    count,
    remaining,
    retryAfterSeconds,
  };
}

/** Formats a freeze/lockout duration in seconds into human-readable text. */
export function formatFreezeTime(seconds: number): string {
  const total = Math.max(1, Math.ceil(seconds));
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} hour${hours === 1 ? "" : "s"}`);
  if (mins > 0) parts.push(`${mins} minute${mins === 1 ? "" : "s"}`);
  if (secs > 0 && hours === 0) parts.push(`${secs} second${secs === 1 ? "" : "s"}`);
  return parts.join(" ") || "1 second";
}

/** Resets a rate-limit counter (e.g. after a successful login or password reset). */
export async function clearRateLimit(key: string): Promise<void> {
  await cache.delete(key);
}
