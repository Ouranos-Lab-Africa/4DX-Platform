/**
 * Sends the 15-minute reminder for weekly meetings, and each person's morning
 * summary. The app does this itself while it's running; this is for a host that
 * lets it sleep. Run every 5 minutes (Render cron in render.yaml): pnpm meeting-reminders
 */
import "dotenv/config";
import { emailsSent } from "../server/notify";
import { runDueReminders } from "../server/schedule";

runDueReminders()
  .then(async ({ meetings, people }) => {
    await emailsSent();
    console.log(meetings.length ? `Reminded: ${meetings.join(", ")}` : "No meetings starting soon.");
    console.log(people.length ? `Morning summary: ${people.join(", ")}` : "No morning summaries to send.");
    process.exit(0);
  })
  .catch((error) => {
    console.error("[reminders] failed", error);
    process.exit(1);
  });
