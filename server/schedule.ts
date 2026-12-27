import { db } from "./db";
import { usedWithin } from "./keepAwake";
import { nextReminderAt, sendMeetingReminders } from "./meetingReminders";
import { sendMorningSummaries } from "./morningSummary";
import { nextMessageAt, sendDueMessages } from "./tellApps";

const EVERY_MS = 5 * 60_000;
const QUIET_MS = 30 * 60_000;
/** Morning messages start on the hour, so it always looks then. */
const HOUR_MS = 60 * 60_000;
const nextHour = () => (Math.floor(Date.now() / HOUR_MS) + 1) * HOUR_MS;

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
  // Every look wakes the database for five minutes, and its free hours are limited. So when nobody is
  // using 4DX, it's left asleep until something is due. New plans can't be missed: making one is using 4DX.
  let nextDue = 0;
  const look = async () => {
    if (!usedWithin(QUIET_MS) && Date.now() < nextDue) return;
    await runDueReminders();
    nextDue = Math.min(await nextReminderAt(db), await nextMessageAt(), nextHour());
  };
  const run = () => look().catch((error) => console.error("[reminders] failed", error));
  g.fourdxReminders = setInterval(run, EVERY_MS);
  g.fourdxReminders.unref?.();
  setTimeout(run, 10_000).unref?.();
}
