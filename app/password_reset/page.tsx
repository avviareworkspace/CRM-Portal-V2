import Link from "next/link";
import { headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { logger } from "../../src/lib/logger";
import { sendMail } from "../../src/lib/mailer";
import { prisma } from "../../src/lib/prisma";
import { fullName } from "../../src/modules/presenters";
import { encodeUid, makeResetToken } from "../../src/modules/auth/reset-tokens";
import { reverse } from "../../src/http/urls";
import { flash, peekFlash } from "../../src/server/flash";
import { formatFreezeTime, rateLimitKey, recordRateLimitHit } from "../../src/server/rate-limit";
import { clientIp, publicOrigin } from "../../src/server/request";
import { BodyClass } from "../../src/components/client-form";
import { PlatformShowcaseLeft } from "../../src/components/login-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "Forgot Password" };

const RESET_WINDOW_SECONDS = 15 * 60;
const RESET_IP_LIMIT = 5;
const RESET_EMAIL_LIMIT = 3;
const RESET_COOLDOWN_SECONDS = 60;

async function requestReset(formData: FormData) {
  "use server";
  const ip = await clientIp();
  const ipHit = await recordRateLimitHit(rateLimitKey("reset-req-ip", ip), RESET_IP_LIMIT, RESET_WINDOW_SECONDS);
  if (ipHit.limited) {
    logger.warn({ ip, waitSeconds: ipHit.retryAfterSeconds }, "password reset request rate limited by IP");
    await flash("error", `Too many password reset requests. Please try again in ${formatFreezeTime(ipHit.retryAfterSeconds)}.`);
    redirect("/password_reset/");
  }

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!email) return;

  const [emailHit, cooldownHit] = await Promise.all([
    recordRateLimitHit(rateLimitKey("reset-req-email", email), RESET_EMAIL_LIMIT, RESET_WINDOW_SECONDS),
    recordRateLimitHit(rateLimitKey("reset-req-cooldown", email), 1, RESET_COOLDOWN_SECONDS),
  ]);
  if (emailHit.limited || cooldownHit.limited) {
    const waitSeconds = Math.max(emailHit.limited ? emailHit.retryAfterSeconds : 0, cooldownHit.limited ? cooldownHit.retryAfterSeconds : 0);
    logger.warn({ ip, waitSeconds }, "password reset request throttled for email");
    await flash("error", `Too many password reset requests. Please try again in ${formatFreezeTime(waitSeconds)}.`);
    redirect("/password_reset/");
  }

  let users: Array<{
    id: number;
    email: string;
    password: string;
    last_login: Date | null;
    first_name: string;
    last_name: string;
  }> = [];
  try {
    users = await prisma.user.findMany({
      where: { email, is_active: true },
      select: { id: true, email: true, password: true, last_login: true, first_name: true, last_name: true },
    });
  } catch (err) {
    unstable_rethrow(err);
    logger.error({ err }, "password reset user lookup failed");
    await flash("error", "Could not process password reset request right now.");
    redirect("/password_reset/");
  }

  if (users.length === 0) {
    await flash("error", "No user found.");
    redirect("/password_reset/");
  }

  try {
    const h = await headers();
    const origin = publicOrigin(new Request("http://127.0.0.1/password_reset/", { headers: h }));

    for (const user of users) {
      if (!user.password || user.password.startsWith("!")) continue;
      const resetUrl = `${origin}${reverse("password_reset_confirm", encodeUid(user.id), makeResetToken(user))}`;
      const body = [
        `Hello ${fullName(user)},`,
        "",
        "We received a request to reset your password for your Avviare CRM account.",
        "",
        resetUrl,
        "",
        "If you did not request this password reset, please ignore this email.",
        "This link will expire in 24 hours.",
        "",
        "Avviare CRM",
      ].join("\n");
      await sendMail(user.email, `Password reset on ${new URL(origin).host}`, body);
    }
  } catch (err) {
    unstable_rethrow(err);
    logger.error({ err }, "password reset email sending failed (check SMTP settings)");
  }
  redirect("/password_reset/done/");
}

export default async function PasswordResetPage() {
  const messages = await peekFlash();
  const errors = messages.filter((m) => m.level === "error").map((m) => m.text);
  return (
    <>
      <BodyClass name="login-custom-body" />
      <link rel="stylesheet" href="/static/assests/css/custom_login.css?v=20261214" precedence="default" />
      <div className="login-split-page">
        <PlatformShowcaseLeft />
        <section className="login-split-right" aria-label="Forgot Password">
          <div className="login-card-wrapper">
            {/* Logo */}
            <div className="login-brand-header">
              <img
                src="/static/assests/AEHlogofull.png"
                alt="Avviare Educational Hub"
                className="login-brand-logo-img"
                width={210}
                height={77}
              />
            </div>

            {/* Title matching login page typography */}
            <div className="login-welcome-title">
              Forgot your <span className="text-highlight-gold">password?</span>
            </div>
            <p className="login-welcome-desc">
              Enter your registered email address below. We will send you a secure link to reset your password.
            </p>

            {errors.length > 0 && (
              <div className="login-error-banner" role="alert">
                <i className="fa-solid fa-circle-exclamation" style={{ marginRight: "8px" }} />
                {errors.join(", ")}
              </div>
            )}

            {/* Auth Form identical to login form */}
            <form action={requestReset} className="login-auth-form">
              <div className="login-input-group">
                <input
                  required
                  id="email"
                  type="email"
                  name="email"
                  className="login-text-input"
                  placeholder="EMAIL ADDRESS"
                  autoComplete="email"
                />
              </div>

              <button type="submit" className="login-action-btn">
                Send reset link
              </button>
            </form>

            {/* Back link matching login styles */}
            <div style={{ marginTop: "24px", textAlign: "center" }}>
              <Link href="/" className="forgot-password-anchor">
                <i className="fa-solid fa-arrow-left" style={{ marginRight: "6px" }} /> Back to sign in
              </Link>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
