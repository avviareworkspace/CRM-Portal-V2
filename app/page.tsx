import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { BodyClass } from "../src/components/client-form";
import { LoginView } from "../src/components/login-view";
import { getCurrentUser } from "../src/server/actor";
import { homeFor } from "../src/server/auth";
import { peekFlash } from "../src/server/flash";

export const dynamic = "force-dynamic";
export const metadata = { title: "Login" };

function readPrefill(raw: string | undefined): { mode: "email" | "phone"; value: string } {
  if (!raw) return { mode: "email", value: "" };
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as { mode?: string; value?: string };
    const mode = parsed.mode === "phone" ? "phone" : "email";
    const value = typeof parsed.value === "string" ? parsed.value : "";
    return { mode, value };
  } catch {
    return { mode: "email", value: "" };
  }
}

export default async function LoginPage() {
  const user = await getCurrentUser();
  const home = user ? homeFor(user.user_type) : null;
  if (home) redirect(home);

  const [messages, jar, headerList] = await Promise.all([peekFlash(), cookies(), headers()]);
  const errors = messages.filter((m) => m.level === "error").map((m) => m.text);
  const prefill = readPrefill(headerList.get("x-login-prefill") ?? jar.get("login_prefill")?.value);

  return (
    <>
      <BodyClass name="login-custom-body" />
      <link rel="stylesheet" href="/static/assests/css/custom_login.css?v=20261217" precedence="default" />
      <LoginView errors={errors} initialMode={prefill.mode} initialIdentifier={prefill.value} />
    </>
  );
}
