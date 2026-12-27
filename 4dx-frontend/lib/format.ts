import type { Health, TaskStatus } from "./types";

const DAY = 86400000;

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function daysFromToday(date: Date) {
  return Math.round((startOfDay(date).getTime() - startOfDay(new Date()).getTime()) / DAY);
}

export function fmtDate(date: Date | string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) {
  if (!date) return "";
  const d = new Date(date);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, sameYear ? opts : { ...opts, year: "numeric" });
}

/** Date and time; pass a timeZone to show it as clocks there read it (e.g. a meeting in the org's zone). */
export function fmtDateTime(date: Date | string | null | undefined, timeZone?: string) {
  if (!date) return "";
  const d = new Date(date);
  return `${d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", timeZone })}, ${d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone })}`;
}

/** "just now", "5 minutes ago", and after a day the date. */
export function fmtRelative(date: Date | string) {
  const minutes = Math.round((Date.now() - new Date(date).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours} ${hours === 1 ? "hour" : "hours"} ago` : `on ${fmtDate(date)}`;
}

export function fmtTime(date: Date | string) {
  return new Date(date).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

export function timeAgo(date: Date | string) {
  const s = Math.round((Date.now() - new Date(date).getTime()) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} d ago`;
  return fmtDate(date);
}

export function fmtNumber(n: number) {
  return Number.isInteger(n) ? n.toLocaleString() : n.toLocaleString(undefined, { maximumFractionDigits: 1 });
}

/** "demos" → "demo" when there is exactly one. Symbols and unusual words are left alone. */
export function fmtUnit(n: number, unit: string) {
  const u = unit.trim();
  if (n !== 1 || !/^[a-z -]+$/i.test(u)) return u;
  if (/ies$/i.test(u)) return `${u.slice(0, -3)}y`;
  if (/(ss|x|ch|sh)es$/i.test(u)) return u.slice(0, -2);
  if (/(ss|us|is)$/i.test(u)) return u;
  return u.replace(/s$/i, "");
}

/** Units written against the number: 88%, ₦2M. */
export function isTightUnit(unit: string) {
  return /^[%₦$€£]/.test(unit.trim());
}

export function fmtValue(n: number, unit: string) {
  const u = unit.trim();
  if (["%"].includes(u)) return `${fmtNumber(n)}%`;
  if (/^[₦$€£]/.test(u)) return `${u[0]}${fmtNumber(n)}${u.slice(1)}`;
  return `${fmtNumber(n)} ${fmtUnit(n, u)}`;
}

export type Tone = "neutral" | "green" | "amber" | "red" | "blue" | "dark";

export function dueLabel(deadline: Date | string | null | undefined, done = false): { text: string; tone: Tone } | null {
  if (!deadline) return null;
  const days = daysFromToday(new Date(deadline));
  if (done) return { text: fmtDate(deadline), tone: "neutral" };
  if (days < 0) return { text: days === -1 ? "Late · yesterday" : `Late · ${-days} days`, tone: "red" };
  if (days === 0) return { text: "Due today", tone: "amber" };
  if (days === 1) return { text: "Due tomorrow", tone: "neutral" };
  if (days < 7) return { text: `Due ${new Date(deadline).toLocaleDateString(undefined, { weekday: "long" })}`, tone: "neutral" };
  return { text: `Due ${fmtDate(deadline)}`, tone: "neutral" };
}

type Troubled = { status: TaskStatus; deadline?: Date | string | null };
export const isStuck = (t: Troubled) => t.status === "BLOCKED";
export const isLate = (t: Troubled) => !["DONE", "DECLINED"].includes(t.status) && Boolean(t.deadline) && daysFromToday(new Date(t.deadline!)) < 0;

export const STATUS_META: Record<TaskStatus, { label: string; tone: Tone; icon: string }> = {
  TODO: { label: "To do", tone: "neutral", icon: "radio_button_unchecked" },
  IN_PROGRESS: { label: "Started", tone: "blue", icon: "timelapse" },
  BLOCKED: { label: "Stuck", tone: "red", icon: "block" },
  DONE: { label: "Done", tone: "green", icon: "check_circle" },
  AWAITING_APPROVAL: { label: "Waiting for approval", tone: "amber", icon: "hourglass_top" },
  DECLINED: { label: "Declined", tone: "neutral", icon: "cancel" },
};

export const HEALTH_META: Record<Health, { label: string; tone: Tone }> = {
  green: { label: "On track", tone: "green" },
  amber: { label: "Behind", tone: "amber" },
  red: { label: "Behind", tone: "red" },
  neutral: { label: "Not started", tone: "neutral" },
};

export const TREND_META = {
  achieved: { label: "Achieved", tone: "green" as Tone },
  on_track: { label: "On track", tone: "green" as Tone },
  at_risk: { label: "Behind", tone: "amber" as Tone },
  behind: { label: "Behind", tone: "red" as Tone },
};

export const ORG_ROLE_LABEL: Record<string, string> = {
  ADMIN: "Admin",
  MD: "MD",
  MD_ASSISTANT: "MD Assistant",
  MEMBER: "Member",
};

export const TEAM_ROLE_LABEL: Record<string, string> = {
  LEAD: "Team Lead",
  DEPUTY: "Deputy",
  MEMBER: "Member",
};

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

export function plural(n: number, one: string, many = `${one}s`) {
  return `${fmtNumber(n)} ${n === 1 ? one : many}`;
}

/** "3 of 20 clients", "88% of 95%". */
export function fmtOf(current: number, target: number, unit: string) {
  return isTightUnit(unit) ? `${fmtValue(current, unit)} of ${fmtValue(target, unit)}` : `${fmtNumber(current)} of ${fmtNumber(target)} ${fmtUnit(target, unit)}`;
}
