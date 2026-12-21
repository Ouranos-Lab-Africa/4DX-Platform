/**
 * Time helpers. Weeks start on Monday 00:00 in the organization's timezone.
 */

type LocalParts = { year: number; month: number; day: number; weekday: number; hour: number; minute: number };

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function safeTimeZone(tz: string | null | undefined): string {
  if (!tz) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return "UTC";
  }
}

export function localParts(date: Date, timeZone: string): LocalParts {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const p = Object.fromEntries(dtf.formatToParts(date).map((x) => [x.type, x.value]));
  return {
    year: Number(p.year),
    month: Number(p.month) - 1,
    day: Number(p.day),
    weekday: WEEKDAYS[p.weekday] ?? 0,
    hour: Number(p.hour),
    minute: Number(p.minute),
  };
}

function offsetMinutes(date: Date, timeZone: string): number {
  const p = localParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month, p.day, p.hour, p.minute);
  const actual = Math.floor(date.getTime() / 60000) * 60000;
  return Math.round((asUtc - actual) / 60000);
}

/** Wall-clock time in `timeZone` → instant. Day overflow (e.g. day 0, day 32) is allowed. */
export function zonedTime(year: number, month: number, day: number, hour: number, minute: number, timeZone: string): Date {
  const guess = Date.UTC(year, month, day, hour, minute);
  const first = offsetMinutes(new Date(guess), timeZone);
  let result = guess - first * 60000;
  const second = offsetMinutes(new Date(result), timeZone);
  if (second !== first) result = guess - second * 60000;
  return new Date(result);
}

/** [start, end) of the week `weeksAgo` weeks before the current one. */
export function weekRange(timeZone: string, now = new Date(), weeksAgo = 0) {
  const p = localParts(now, timeZone);
  const sinceMonday = (p.weekday + 6) % 7;
  const startDay = p.day - sinceMonday - 7 * weeksAgo;
  const start = zonedTime(p.year, p.month, startDay, 0, 0, timeZone);
  return {
    start,
    end: zonedTime(p.year, p.month, startDay + 7, 0, 0, timeZone),
    /** "Mon, 14 Dec", formatted in the org's timezone so every viewer sees the same Monday. */
    label: new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone }).format(start),
  };
}

/**
 * Share of the work week (Mon–Fri) already behind us, counting whole days
 * before today. Used to judge "on pace" mid-week. Past weeks are 1.
 */
export function weekPace(timeZone: string, now = new Date(), weeksAgo = 0): number {
  if (weeksAgo > 0) return 1;
  const p = localParts(now, timeZone);
  const sinceMonday = (p.weekday + 6) % 7;
  return Math.min(1, sinceMonday / 5);
}

export const MEETING_WINDOW_BEFORE_MIN = 15;
export const MEETING_WINDOW_AFTER_MIN = 60;

export function parseMeetingTime(time: string | null | undefined): { hour: number; minute: number } | null {
  if (!time) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

/**
 * The meeting occurrence that is either still "on" (started less than an
 * hour ago) or the next one to come.
 */
export function upcomingMeeting(
  day: number | null | undefined,
  time: string | null | undefined,
  timeZone: string,
  now = new Date(),
): Date | null {
  const t = parseMeetingTime(time);
  if (day === null || day === undefined || day < 0 || day > 6 || !t) return null;
  const p = localParts(now, timeZone);
  const delta = (day - p.weekday + 7) % 7;
  for (const shift of [delta - 7, delta, delta + 7]) {
    const occ = zonedTime(p.year, p.month, p.day + shift, t.hour, t.minute, timeZone);
    if (occ.getTime() + MEETING_WINDOW_AFTER_MIN * 60000 > now.getTime()) return occ;
  }
  return null;
}

export function isInMeetingWindow(start: Date, now = new Date()) {
  const ms = now.getTime() - start.getTime();
  return ms >= -MEETING_WINDOW_BEFORE_MIN * 60000 && ms < MEETING_WINDOW_AFTER_MIN * 60000;
}
