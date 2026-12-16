"use client";

import Link from "next/link";
import { useState } from "react";

interface LoginViewProps {
  errors: string[];
  initialMode?: "email" | "phone";
  initialIdentifier?: string;
}

export function PlatformShowcaseLeft() {
  return (
    <section className="login-split-left" aria-label="Avviare Educational Hub Platform Showcase">
      <div className="split-left-overlay">
        {/* Main Hero Header */}
        <div className="ad-header-group">
          <div className="ad-kicker">
            <span className="ad-kicker-badge">AVVIARE EDUCATIONAL HUB</span> ADMISSIONS CRM
          </div>
          <h1 className="ad-batch-title">Student Admissions &amp; Counselling</h1>
          <h2 className="ad-subhead">Manage Inquiries, Follow-ups, and Admissions in One Place</h2>
          <p className="ad-description">
            Track prospective students from first inquiry through counselling, school &amp; graduation profiling,
            and post-admission onboarding with full accountability.
          </p>
        </div>

        {/* Platform Highlights */}
        <div className="ad-stats-container">
          <div className="ad-hero-stat">
            <div className="ad-stat-big-number">360°</div>
            <div className="ad-stat-big-label">Lead to Admission Tracking</div>
          </div>
          <div className="ad-stat-list">
            <div className="ad-stat-pill">
              <span className="ad-stat-value">Counsellor Queues</span>
              <span className="ad-stat-tag">Calls, Visits &amp; Follow-ups</span>
            </div>
            <div className="ad-stat-pill">
              <span className="ad-stat-value">Smart Routing</span>
              <span className="ad-stat-tag">UG &amp; PG Program Workflows</span>
            </div>
            <div className="ad-stat-pill">
              <span className="ad-stat-value">After Admission</span>
              <span className="ad-stat-tag">Enrollment &amp; Student Care</span>
            </div>
          </div>
        </div>

        <p className="ad-support-highlight">
          Avviare Educational Hub · Admissions Counselling &amp; Operations Portal.
        </p>
      </div>
    </section>
  );
}

export function LoginView({ errors, initialMode = "email", initialIdentifier = "" }: LoginViewProps) {
  const [activeTab, setActiveTab] = useState<"email" | "phone">(initialMode);
  const [emailValue, setEmailValue] = useState(initialMode === "email" ? initialIdentifier : "");
  const [phoneValue, setPhoneValue] = useState(initialMode === "phone" ? initialIdentifier : "");
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="login-split-page">
      <PlatformShowcaseLeft />


      {/* Right Login Section */}
      <section className="login-split-right" aria-label="Sign in">
        {/* Centered Login Card Form */}
        <div className="login-card-wrapper">
          {/* Logo & Institute Branding */}
          <div className="login-brand-header">
            <img
              src="/static/assests/AEHlogofull.png"
              alt="Avviare Educational Hub"
              className="login-brand-logo-img"
              width={210}
              height={77}
            />
          </div>

          {/* Welcome Title */}
          <div className="login-welcome-title">
            Welcome <span className="text-highlight-gold">back</span>
          </div>
          <p className="login-welcome-desc">
            Sign in to access your leads, calling queues, and admissions dashboard.
          </p>

          {/* Email / Phone Segmented Tab Toggle */}
          <div className="login-tabs-switcher" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "email"}
              className={`login-switch-tab ${activeTab === "email" ? "active" : ""}`}
              onClick={() => setActiveTab("email")}
            >
              EMAIL
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "phone"}
              className={`login-switch-tab ${activeTab === "phone" ? "active" : ""}`}
              onClick={() => setActiveTab("phone")}
            >
              PHONE
            </button>
          </div>

          {/* Flash Error Banner */}
          {errors.length > 0 && (
            <div className="login-error-banner" role="alert">
              <i className="fa-solid fa-circle-exclamation" style={{ marginRight: "8px" }} />
              {errors.join(", ")}
            </div>
          )}

          {/* Sign In Form */}
          <form action="/doLogin/" method="post" className="login-auth-form">
            {activeTab === "email" ? (
              <div className="login-input-group">
                <input
                  required
                  id="email"
                  type="email"
                  name="email"
                  className="login-text-input"
                  placeholder="EMAIL ADDRESS"
                  autoComplete="username"
                  value={emailValue}
                  onChange={(e) => setEmailValue(e.target.value)}
                />
              </div>
            ) : (
              <div className="login-phone-group">
                <span className="login-phone-prefix">+91</span>
                <input
                  required
                  id="phone"
                  type="tel"
                  name="phone"
                  className="login-text-input phone-input"
                  placeholder="PHONE NUMBER"
                  autoComplete="tel"
                  inputMode="tel"
                  value={phoneValue}
                  onChange={(e) => setPhoneValue(e.target.value)}
                />
              </div>
            )}

            <div className="login-input-group password-field-group">
              <input
                required
                id="password"
                type={showPassword ? "text" : "password"}
                name="password"
                className="login-text-input password-input"
                placeholder="PASSWORD"
                autoComplete="current-password"
              />
              <button
                type="button"
                className="password-reveal-btn"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                title={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                    <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                    <line x1="1" y1="1" x2="23" y2="23" />
                  </svg>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                )}
              </button>
            </div>

            {/* Remember Me and Forgot Password */}
            <div className="login-remember-forgot-row">
              <label className="remember-checkbox-label">
                <input type="checkbox" name="remember" className="custom-checkbox" />
                <span>Remember me</span>
              </label>
              <Link href="/password_reset/" className="forgot-password-anchor">
                Forgot password?
              </Link>
            </div>

            {/* Sign in Button */}
            <button type="submit" className="login-action-btn">
              Sign in
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
