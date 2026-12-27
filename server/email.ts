import { Resend } from "resend";
import { db } from "./db";
import { sendFromOutlook } from "./outlook";

const resendApiKey = process.env.RESEND_API_KEY;
const resend = resendApiKey && resendApiKey !== "undefined" ? new Resend(resendApiKey) : null;
const emailFrom = process.env.EMAIL_FROM || "4DX Platform <onboarding@resend.dev>";

/** Emails go out once an Outlook mailbox is linked, or a Resend key is set. Until then, people should be told they don't. */
export async function emailWorks() {
  return Boolean(resend) || (await db.mailbox.count()) > 0;
}

export function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/** From the linked Outlook mailbox of the person's company; from Resend when there is none, or when Outlook fails. */
export async function sendEmail({ to, subject, html }: { to: string; subject: string; html: string }): Promise<boolean> {
  const box = await db.mailbox.findFirst({ where: { org: { memberships: { some: { user: { email: to } } } } } });
  if (box && (await sendFromOutlook(box, { to, subject, html }))) return true;
  if (!resend) return false;
  const { error } = await resend.emails.send({ from: emailFrom, to, subject, html });
  if (error) console.error("[email] Resend said:", error.message);
  return !error;
}

export async function sendPasswordResetEmail({
  to,
  name,
  resetUrl,
}: {
  to: string;
  name: string;
  resetUrl: string;
}): Promise<boolean> {
  try {
    return await sendEmail({
      to,
      subject: "Reset your 4DX password",
      html: `
        <h2>Hi ${escapeHtml(name)},</h2>
        <p>We received a request to reset your 4DX Platform password.</p>
        <p><a href="${escapeHtml(resetUrl)}">Reset your password</a></p>
        <p>This link expires in 30 minutes. If you did not request it, you can ignore this email.</p>
      `,
    });
  } catch (error) {
    console.error("Password reset email failed:", error);
    return false;
  }
}
