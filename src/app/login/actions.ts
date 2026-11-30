"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createLoginCode, redeemLoginCode } from "../../server/accounts";
import { sendLoginCode } from "../../server/email";
import { seedDefaultLibrary } from "../../server/s3";
import { AttemptLimiter } from "../../server/rate-limit";
import {
  allowedEmails,
  normalizeCode,
  normalizeEmail,
  safeRedirectPath,
  SESSION_COOKIE,
  SESSION_MAX_AGE_S,
} from "../../server/session";
import { errorMessage } from "../../errors";

export interface LoginState {
  step: "email" | "code";
  email: string;
  error: string | null;
}

const sends = new AttemptLimiter();
const guesses = new AttemptLimiter();

const minutes = (ms: number) => Math.max(1, Math.ceil(ms / 60_000));

export async function login(previous: LoginState, form: FormData): Promise<LoginState> {
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const intent = form.get("intent");

  if (intent === "back") return { step: "email", email: previous.email, error: null };

  if (intent === "verify") {
    const email = normalizeEmail(form.get("email")) ?? "";
    const code = normalizeCode(form.get("code"));
    const wait = guesses.retryAfter(ip);
    if (wait > 0) return { step: "code", email, error: `Too many tries. Wait ${minutes(wait)} min.` };
    if (!email || !code) return { step: "code", email, error: "Enter the 6-digit code from the email." };

    let redeemed: Awaited<ReturnType<typeof redeemLoginCode>>;
    try {
      redeemed = await redeemLoginCode(email, code);
    } catch (error) {
      return { step: "code", email, error: errorMessage(error) };
    }
    if (!redeemed) {
      guesses.record(ip);
      return { step: "code", email, error: "That code didn't work. Check the email and try again." };
    }
    guesses.reset(ip);
    if (redeemed.created) {
      try {
        await seedDefaultLibrary(redeemed.accountId);
      } catch (error) {
        console.error("Couldn't copy the default library for a new account", error);
      }
    }
    (await cookies()).set(SESSION_COOKIE, redeemed.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_MAX_AGE_S,
    });
    redirect(safeRedirectPath(form.get("next")));
  }

  const raw = String(form.get("email") ?? "");
  const email = normalizeEmail(raw);
  if (!email) return { step: "email", email: raw, error: "Enter a valid email address." };
  const wait = sends.retryAfter(ip);
  if (wait > 0) return { step: "email", email, error: `Too many requests. Wait ${minutes(wait)} min.` };
  sends.record(ip);

  // Same answer either way, so the page doesn't reveal who can sign in.
  if (allowedEmails().has(email)) {
    try {
      const code = await createLoginCode(email);
      if (code === "rate-limited") {
        return { step: "email", email, error: "Too many codes sent to this address. Wait a few minutes." };
      }
      await sendLoginCode(email, code);
    } catch (error) {
      return { step: "email", email, error: errorMessage(error) };
    }
  }
  return { step: "code", email, error: null };
}
