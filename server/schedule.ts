import { db } from "./db";
import { sendMeetingReminders } from "./meetingReminders";
import { sendMorningSummaries } from "./morningSummary";
import { sendDueMessages } from "./tellApps";

const EVERY_MS = 5 * 60_000;

/** Both are safe to run from several places at once: whatever is sent is claimed first. */
export async function runDueReminders() {
  const meetings = await sendMeetingReminders(db);
  const people = await sendMorningSummaries(db);
  const messages = await sendDueMessages();
  return { meetings, people, messages };
}

/** The app looks for itself every five minutes, so reminders work wherever it runs, without a separate job. */
export function startReminders() {
  const g = globalThis as { fourdxReminders?: ReturnType<typeof setInterval> };
  if (g.fourdxReminders) return;
  const run = () => runDueReminders().catch((error) => console.error("[reminders] failed", error));
  g.fourdxReminders = setInterval(run, EVERY_MS);
  g.fourdxReminders.unref?.();
  setTimeout(run, 10_000).unref?.();
}
