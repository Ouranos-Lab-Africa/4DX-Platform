/**
 * Sends the 15-minute reminder for weekly meetings. Run every 5 minutes
 * (Render cron in render.yaml):  pnpm meeting-reminders
 */
import "dotenv/config";
import { db } from "../server/db";
import { sendMeetingReminders } from "../server/meetingReminders";

sendMeetingReminders(db)
  .then((sent) => {
    console.log(sent.length ? `Reminded: ${sent.join(", ")}` : "No meetings starting soon.");
    process.exit(0);
  })
  .catch((error) => {
    console.error("[meeting-reminders] failed", error);
    process.exit(1);
  });
