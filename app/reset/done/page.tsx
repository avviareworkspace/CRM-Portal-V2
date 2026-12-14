import Link from "next/link";
import { BodyClass } from "../../../src/components/client-form";
import { PlatformShowcaseLeft } from "../../../src/components/login-view";
import { peekFlash } from "../../../src/server/flash";

export const dynamic = "force-dynamic";
export const metadata = { title: "Password Reset Complete" };

export default async function PasswordResetCompletePage() {
  const messages = await peekFlash();
  return (
    <>
      <BodyClass name="login-custom-body" />
      <link rel="stylesheet" href="/static/assests/css/custom_login.css?v=20261214" precedence="default" />
      <div className="login-split-page">
        <PlatformShowcaseLeft />
        <section className="login-split-right" aria-label="Password Reset Complete">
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

            {/* Title */}
            <div className="login-welcome-title">
              Password <span className="text-highlight-gold">updated</span>
            </div>
            <p className="login-welcome-desc">
              Your password has been changed successfully. You can now sign in with your new credentials.
            </p>

            {messages.map((message) => (
              <div key={message.text} className="alert alert-success w-100 mb-3">
                {message.text}
              </div>
            ))}

            <div style={{ width: "100%", marginTop: "12px" }}>
              <Link
                href="/"
                className="login-action-btn"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  textDecoration: "none",
                }}
              >
                Sign in now
              </Link>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
