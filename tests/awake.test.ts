import assert from "node:assert/strict";
import { test } from "node:test";
import { isWorkTime } from "../server/keepAwake";

test("the site keeps itself awake only in work hours, in the company's own time", () => {
  const at = (iso: string) => isWorkTime(new Date(iso), "Africa/Lagos");
  assert.equal(at("2026-12-28T05:30:00Z"), true); // Monday 6:30
  assert.equal(at("2026-12-28T04:30:00Z"), false); // Monday 5:30
  assert.equal(at("2026-12-28T17:59:00Z"), true); // Monday 18:59
  assert.equal(at("2026-12-28T18:00:00Z"), false); // Monday 19:00
  assert.equal(at("2026-12-27T10:00:00Z"), false); // Sunday
});
