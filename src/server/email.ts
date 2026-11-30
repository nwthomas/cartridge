import "server-only";
import { Resend } from "resend";
import { CODE_TTL_MINUTES } from "./session";

/**
 * Emails a sign-in code through Resend (RESEND_API_KEY, RESEND_EMAIL_FROM). In local
 * development without a key, the code is printed to the server log instead.
 */
export async function sendLoginCode(email: string, code: string): Promise<void> {
  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_EMAIL_FROM?.trim();
  if (!key || !from) {
    if (process.env.NODE_ENV === "development") {
      console.info(
        `cartridge: sign-in code for ${email}: ${code} (set RESEND_API_KEY and RESEND_EMAIL_FROM to email it)`,
      );
      return;
    }
    throw new Error("Email isn't configured: set RESEND_API_KEY and RESEND_EMAIL_FROM");
  }

  const { error } = await new Resend(key).emails.send({
    from,
    to: email,
    subject: `Your Cartridge code: ${code}`,
    text: `Your Cartridge sign-in code is ${code}.\n\nIt expires in ${CODE_TTL_MINUTES} minutes. If you didn't ask for it, ignore this email.`,
    html: `<div style="font-family:system-ui,-apple-system,sans-serif;font-size:15px;color:#111">
  <p>Your Cartridge sign-in code:</p>
  <p style="font-size:32px;font-weight:700;letter-spacing:6px;margin:16px 0">${code}</p>
  <p style="color:#666">It expires in ${CODE_TTL_MINUTES} minutes. If you didn't ask for it, ignore this email.</p>
</div>`,
  });
  if (error) throw new Error(`Couldn't send the email (${error.name}: ${error.message})`);
}
