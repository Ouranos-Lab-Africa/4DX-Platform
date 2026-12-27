/** Runs once when the server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Not waited for: the server opens its doors after this function ends.
  void import("../server/warmUp").then((w) => w.startWarmingUp());
  if (process.env.DISABLE_REMINDERS) return;
  const { startReminders } = await import("../server/schedule");
  startReminders();
  const { startKeepingAwake } = await import("../server/keepAwake");
  startKeepingAwake();
}
