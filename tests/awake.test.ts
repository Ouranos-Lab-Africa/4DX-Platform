import assert from "node:assert/strict";
import { test } from "node:test";
import { isDaytime } from "../server/keepAwake";

test("the site keeps itself awake only in the daytime, in the company's own time", () => {
  const at = (iso: string) => isDaytime(new Date(iso), "Africa/Lagos");
  assert.equal(at("2026-12-28T05:30:00Z"), true); // Monday 6:30
  assert.equal(at("2026-12-28T04:30:00Z"), false); // Monday 5:30
  assert.equal(at("2026-12-28T20:59:00Z"), true); // Monday 21:59
  assert.equal(at("2026-12-28T21:00:00Z"), false); // Monday 22:00
  assert.equal(at("2026-12-27T10:00:00Z"), true); // Sunday
});
