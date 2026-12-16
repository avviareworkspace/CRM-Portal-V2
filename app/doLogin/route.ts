import { NextResponse } from "next/server";
import { logger } from "../../src/lib/logger";
import { hashPassword, passwordNeedsRehash, simulatePasswordCheck, verifyPassword } from "../../src/lib/password";
import { extractCleanPhone } from "../../src/lib/phone";
import { prisma } from "../../src/lib/prisma";
import { homeFor, sessionAuthHash, USER_TYPE_ADMIN } from "../../src/server/auth";
import { flash } from "../../src/server/flash";
import { baseCookieOptions } from "../../src/server/cookies";
import { clearRateLimit, formatFreezeTime, isRateLimited, rateLimitKey, recordRateLimitHit } from "../../src/server/rate-limit";
import { clientIp, publicOrigin } from "../../src/server/request";
import { createSession } from "../../src/server/session";
import { sessionCookieOptions } from "../../src/server/session-cookie";

export const dynamic = "force-dynamic";

export function GET() {
  return new NextResponse("<h4>Denied</h4>", { status: 405, headers: { "content-type": "text/html; charset=utf-8" } });
}

function redirectWithPublicOrigin(path: string, request: Request): NextResponse {
  // 303 after POST so the browser always follows with GET on the public origin.
  return NextResponse.redirect(new URL(path, `${publicOrigin(request)}/`), 303);
}

const LOGIN_WINDOW_SECONDS = 15 * 60;
const LOGIN_IP_LIMIT = 10;
const LOGIN_ACCOUNT_LIMIT = 5;

function rateLimitedLoginResponse(retryAfterSeconds: number): NextResponse {
  const seconds = Math.max(1, Math.ceil(retryAfterSeconds || LOGIN_WINDOW_SECONDS));
  const waitLabel = formatFreezeTime(seconds);
  const html =
    '<!doctype html><html><head><meta charset="utf-8"><title>Too Many Attempts</title></head>' +
    '<body style="font-family:system-ui,sans-serif;background:#f8fafc;display:grid;place-items:center;min-height:100vh;margin:0">' +
    '<div style="background:#fff;border:1px solid #e2e8f0;border-top:4px solid #0B7200;border-radius:10px;padding:2rem;max-width:440px;text-align:center">' +
    '<h1 style="font-size:1.25rem;margin:0 0 .5rem;color:#18204A">Too many login attempts</h1>' +
    `<p style="color:#475569;margin:0 0 1.25rem">Login is temporarily frozen. Please try again in <strong>${waitLabel}</strong>.</p>` +
    '<a href="/" style="display:inline-block;background:#0B7200;color:#fff;text-decoration:none;padding:.55rem 1.1rem;border-radius:6px;font-weight:600">Back to sign in</a>' +
    "</div></body></html>";
  return new NextResponse(html, {
    status: 429,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "Retry-After": String(seconds),
      "Cache-Control": "private, no-store, max-age=0, must-revalidate",
    },
  });
}

export async function POST(request: Request) {
  const ip = await clientIp();
  const body = await request.formData();
  const email = String(body.get("email") ?? "").trim().toLowerCase();
  const phone = String(body.get("phone") ?? "").trim();
  const password = String(body.get("password") ?? "");
  const cleanPhone = extractCleanPhone(phone || email);
  const identifier = email && email.includes("@") ? email : cleanPhone || email || phone;

  const ipKey = rateLimitKey("login-ip", ip);
  const acctKey = identifier ? rateLimitKey("login-acct", identifier) : null;

  const [ipCheck, acctCheck] = await Promise.all([
    isRateLimited(ipKey, LOGIN_IP_LIMIT),
    acctKey ? isRateLimited(acctKey, LOGIN_ACCOUNT_LIMIT) : Promise.resolve({ limited: false, count: 0, retryAfterSeconds: 0 }),
  ]);
  if (ipCheck.limited || acctCheck.limited) {
    const waitSeconds = Math.max(ipCheck.limited ? ipCheck.retryAfterSeconds : 0, acctCheck.limited ? acctCheck.retryAfterSeconds : 0);
    logger.warn({ ip, hasAccountKey: Boolean(acctKey), waitSeconds }, "login blocked by rate limiter");
    return rateLimitedLoginResponse(waitSeconds);
  }

  let user = null;
  if (email && email.includes("@")) {
    user = await prisma.user.findFirst({ where: { email } });
  } else {
    const rawTarget = phone || email;
    if (cleanPhone && cleanPhone.length >= 7) {
      const variants = Array.from(
        new Set([rawTarget, cleanPhone, `+91${cleanPhone}`, `91${cleanPhone}`, `0${cleanPhone}`].filter(Boolean)),
      );
      user = await prisma.user.findFirst({
        where: {
          OR: variants.map((p) => ({ phone: p })),
        },
      });
    } else if (email) {
      user = await prisma.user.findFirst({ where: { email } });
    }
  }

  const valid = user ? await verifyPassword(password, user.password) : (await simulatePasswordCheck(password), false);

  if (!user || !valid || !user.is_active) {
    const [ipHit, acctHit] = await Promise.all([
      recordRateLimitHit(ipKey, LOGIN_IP_LIMIT, LOGIN_WINDOW_SECONDS),
      acctKey ? recordRateLimitHit(acctKey, LOGIN_ACCOUNT_LIMIT, LOGIN_WINDOW_SECONDS) : Promise.resolve(null),
    ]);
    if (ipHit.limited || acctHit?.limited) {
      const waitSeconds = Math.max(ipHit.limited ? ipHit.retryAfterSeconds : 0, acctHit?.limited ? acctHit.retryAfterSeconds : 0);
      logger.warn({ ip, ipCount: ipHit.count, acctCount: acctHit?.count ?? 0, waitSeconds }, "login rate limit triggered");
      return rateLimitedLoginResponse(waitSeconds);
    }
    const remaining = Math.min(ipHit.remaining, acctHit ? acctHit.remaining : ipHit.remaining);
    const hint = remaining > 0 && remaining <= 2 ? ` (${remaining} attempt${remaining === 1 ? "" : "s"} remaining before temporary lockout)` : "";
    const message = !user ? `No user found.${hint}` : `Invalid email/phone or password.${hint}`;
    await flash("error", message);
    const response = redirectWithPublicOrigin("/", request);
    const encodedFlash = Buffer.from(JSON.stringify([{ level: "error", text: message }])).toString("base64url");
    response.cookies.set("crmflash", encodedFlash, baseCookieOptions(60));
    const mode = phone && !email ? "phone" : "email";
    const prefillValue = user ? (phone ? phone : email) : "";
    if (prefillValue) {
      response.cookies.set("login_prefill", Buffer.from(JSON.stringify({ mode, value: prefillValue })).toString("base64url"), baseCookieOptions(60));
    } else {
      response.cookies.delete("login_prefill");
    }
    return response;
  }

  if (acctKey) await clearRateLimit(acctKey);

  const home = homeFor(user.user_type);
  if (!home) {
    await flash("error", "Invalid user type");
    return redirectWithPublicOrigin("/", request);
  }

  const previousLogin = user.last_login;
  const passwordHash = passwordNeedsRehash(user.password) ? await hashPassword(password) : user.password;
  await prisma.user.update({ where: { id: user.id }, data: { last_login: new Date(), password: passwordHash } });
  const sessionCookie = await createSession({
    userId: user.id,
    authHash: sessionAuthHash(passwordHash),
    ...(user.user_type === USER_TYPE_ADMIN
      ? { adminLoginSince: previousLogin ? previousLogin.toISOString() : null, showWebsiteLeadsLoginAlert: true }
      : {}),
  });

  // Set the cookie on the redirect response itself — reliable across Hostinger/proxies.
  const response = redirectWithPublicOrigin(home, request);
  response.cookies.set(sessionCookie.name, sessionCookie.value, sessionCookieOptions());
  response.cookies.delete("login_prefill");
  response.headers.set("Cache-Control", "private, no-store, max-age=0, must-revalidate");
  return response;
}
