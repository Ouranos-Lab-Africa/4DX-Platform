import type { TRPCError } from "@trpc/server";
import { ZodError } from "zod";

const BY_CODE: Partial<Record<TRPCError["code"], string>> = {
  UNAUTHORIZED: "You've been signed out. Sign in again.",
  FORBIDDEN: "You can't do this. Ask your Team Lead or Admin.",
  NOT_FOUND: "That isn't here any more. Refresh the page.",
  INTERNAL_SERVER_ERROR: "Something went wrong on our side. Try again in a moment.",
};

type Issue = ZodError["issues"][number];
function plainIssue(issue: Issue) {
  if (issue.code === "invalid_format" && issue.format === "email") return "That email doesn't look right. It should be like ada@company.com.";
  // Zod's own words start like this; ours don't.
  if (!/^(Invalid|Too (big|small)|Unrecognized)/.test(issue.message)) return issue.message;
  if (issue.code === "too_big") return issue.origin === "string" ? `That's too long. Keep it to ${issue.maximum} letters.` : `That number is too big. The most is ${issue.maximum}.`;
  if (issue.code === "too_small") return issue.origin === "string" ? (Number(issue.minimum) > 1 ? `That's too short. It needs ${issue.minimum} letters or more.` : "Something is still empty. Fill it in and try again.") : "That number is too small. It has to be more than 0.";
  return "Something on this form isn't right. Check it and try again.";
}

/** What went wrong and what to do about it. */
export function plainError(error: TRPCError) {
  if (error.cause instanceof ZodError) return [...new Set(error.cause.issues.map(plainIssue))].join(" ");
  // Without words of its own, an error's message is just its code.
  if (error.code === "INTERNAL_SERVER_ERROR" || !error.message || error.message === error.code) return BY_CODE[error.code] ?? "That didn't work. Try again.";
  return error.message;
}
