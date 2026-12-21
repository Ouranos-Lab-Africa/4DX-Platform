import { test } from "node:test";
import assert from "node:assert/strict";
import { isInMeetingWindow, upcomingMeeting, weekPace, weekRange } from "../server/time";

test("weeks start Monday 00:00 in the org timezone (Lagos = UTC+1)", () => {
  // Thursday 18 Dec 2026, 10:00 UTC
  const now = new Date("2026-12-18T10:00:00Z");
  const { start, end } = weekRange("Africa/Lagos", now);
  assert.equal(start.toISOString(), "2026-12-13T23:00:00.000Z"); // Mon 14 Dec 00:00 Lagos
  assert.equal(end.toISOString(), "2026-12-20T23:00:00.000Z");
  const last = weekRange("Africa/Lagos", now, 1);
  assert.equal(last.end.toISOString(), start.toISOString());
});

test("Sunday late night still belongs to the same week", () => {
  const now = new Date("2026-12-20T22:30:00Z"); // Sun 23:30 Lagos
  assert.equal(weekRange("Africa/Lagos", now).start.toISOString(), "2026-12-13T23:00:00.000Z");
});

test("pace counts whole work days already behind us", () => {
  assert.equal(weekPace("UTC", new Date("2026-12-14T12:00:00Z")), 0); // Monday
  assert.equal(weekPace("UTC", new Date("2026-12-17T12:00:00Z")), 0.6); // Thursday
  assert.equal(weekPace("UTC", new Date("2026-12-19T12:00:00Z")), 1); // Saturday
  assert.equal(weekPace("UTC", new Date("2026-12-14T12:00:00Z"), 1), 1); // past week
});

test("upcoming meeting: next Monday 09:00, and stays 'on' for an hour", () => {
  const thu = new Date("2026-12-17T12:00:00Z");
  assert.equal(upcomingMeeting(1, "09:00", "Africa/Lagos", thu)?.toISOString(), "2026-12-21T08:00:00.000Z");
  const during = new Date("2026-12-21T08:40:00Z");
  const occ = upcomingMeeting(1, "09:00", "Africa/Lagos", during)!;
  assert.equal(occ.toISOString(), "2026-12-21T08:00:00.000Z");
  assert.equal(isInMeetingWindow(occ, during), true);
  assert.equal(isInMeetingWindow(occ, new Date("2026-12-21T07:50:00Z")), true); // 10 min before
  assert.equal(isInMeetingWindow(occ, new Date("2026-12-21T07:40:00Z")), false); // 20 min before
  assert.equal(upcomingMeeting(null, "09:00", "UTC", thu), null);
  assert.equal(upcomingMeeting(1, "9am", "UTC", thu), null);
});
