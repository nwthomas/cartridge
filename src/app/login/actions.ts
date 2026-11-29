"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { loginCode, safeEqual, SESSION_COOKIE, SESSION_MAX_AGE_S, sessionToken } from "../../server/auth";

export interface LoginState {
  error: string | null;
}

/** Only same-site paths, so the login form can't be used as an open redirect. */
function safeNext(value: FormDataEntryValue | null): string {
  const next = typeof value === "string" ? value : "/";
  return next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

export async function login(_previous: LoginState, form: FormData): Promise<LoginState> {
  const code = loginCode();
  const next = safeNext(form.get("next"));
  if (!code) redirect(next);

  const attempt = String(form.get("code") ?? "").trim();
  // Slow down guessing a little.
  await new Promise((resolve) => setTimeout(resolve, 400));
  if (!safeEqual(attempt, code)) return { error: "That code didn't work." };

  (await cookies()).set(SESSION_COOKIE, await sessionToken(code), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_S,
  });
  redirect(next);
}
