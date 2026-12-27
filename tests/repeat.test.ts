import assert from "node:assert/strict";
import { test } from "node:test";
import { nextDeadline } from "../server/repeat";

const LAGOS = "Africa/Lagos";
const due = (iso: string, repeat: "WORKDAY" | "WEEK" | "MONTH", now: string) => nextDeadline(new Date(iso), repeat, LAGOS, new Date(now)).toISOString();

test("every work day skips the weekend", () => {
  assert.equal(due("2026-12-24T22:59:00Z", "WORKDAY", "2026-12-24T10:00:00Z"), "2026-12-25T22:59:00.000Z");
  assert.equal(due("2026-12-25T22:59:00Z", "WORKDAY", "2026-12-25T10:00:00Z"), "2026-12-28T22:59:00.000Z");
});

test("every week keeps its day, finished early or weeks late", () => {
  assert.equal(due("2026-12-25T22:59:00Z", "WEEK", "2026-12-22T10:00:00Z"), "2027-01-01T22:59:00.000Z");
  assert.equal(due("2026-12-04T22:59:00Z", "WEEK", "2026-12-22T10:00:00Z"), "2026-12-25T22:59:00.000Z");
});

test("every month keeps its date, and the last day stays the last day", () => {
  assert.equal(due("2026-12-15T22:59:00Z", "MONTH", "2026-12-14T10:00:00Z"), "2027-01-15T22:59:00.000Z");
  assert.equal(due("2027-01-31T22:59:00Z", "MONTH", "2027-01-30T10:00:00Z"), "2027-02-28T22:59:00.000Z");
  assert.equal(due("2027-02-28T22:59:00Z", "MONTH", "2027-02-20T10:00:00Z"), "2027-03-31T22:59:00.000Z");
  assert.equal(due("2027-01-30T22:59:00Z", "MONTH", "2027-01-20T10:00:00Z"), "2027-02-28T22:59:00.000Z");
});
