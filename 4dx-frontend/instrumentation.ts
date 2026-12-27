/** Runs once when the server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.DISABLE_REMINDERS) return;
  const { startReminders } = await import("../server/schedule");
  startReminders();
  const { startKeepingAwake } = await import("../server/keepAwake");
  startKeepingAwake();
}
