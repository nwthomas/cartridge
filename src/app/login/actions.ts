"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { AttemptLimiter } from "../../server/rate-limit";
import { loginCode, safeEqual, SESSION_COOKIE, SESSION_MAX_AGE_S, sessionToken } from "../../server/session";

export interface LoginState {
  error: string | null;
}

const limiter = new AttemptLimiter();

/** Only same-site paths, so the login form can't be used as an open redirect. */
function safeNext(value: FormDataEntryValue | null): string {
  const next = typeof value === "string" ? value : "/";
  return next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

export async function login(_previous: LoginState, form: FormData): Promise<LoginState> {
  const code = loginCode();
  const next = safeNext(form.get("next"));
  if (!code) redirect(next);

  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const wait = limiter.retryAfter(ip);
  if (wait > 0) return { error: `Too many tries. Wait ${Math.ceil(wait / 60000)} min.` };

  const attempt = String(form.get("code") ?? "").trim();
  if (!safeEqual(attempt, code)) {
    limiter.fail(ip);
    return { error: "That code didn't work." };
  }
  limiter.succeed(ip);

  (await cookies()).set(SESSION_COOKIE, await sessionToken(code), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_S,
  });
  redirect(next);
}
