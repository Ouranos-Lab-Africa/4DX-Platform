import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { isWorkTime, startKeepingAwake } from "../server/keepAwake";

test("work time is Monday to Friday, 6:00 to 19:00 in Lagos", () => {
  const at = (iso: string) => isWorkTime(Date.parse(iso));
  assert.equal(at("2027-01-04T04:59:00Z"), false); // Monday, 5:59 in Lagos
  assert.equal(at("2027-01-04T05:00:00Z"), true);
  assert.equal(at("2027-01-08T17:59:00Z"), true); // Friday, 18:59
  assert.equal(at("2027-01-08T18:00:00Z"), false);
  assert.equal(at("2027-01-09T12:00:00Z"), false); // Saturday
  assert.equal(at("2027-01-10T12:00:00Z"), false); // Sunday
});

test("the site visits itself every 10 minutes in work time, or all day and night, or never", () => {
  const visitsIn = (mode: string | undefined, days: number) => {
    // From Monday 4 January 2027, midnight in Lagos.
    mock.timers.enable({ apis: ["setInterval", "Date"], now: Date.parse("2027-01-03T23:00:00Z") });
    const visits: string[] = [];
    mock.method(globalThis, "fetch", async (url: string) => (visits.push(url), new Response("")));
    process.env.RENDER_EXTERNAL_URL = "https://4dx.test";
    if (mode) process.env.KEEP_AWAKE = mode;
    startKeepingAwake();
    for (let i = 0; i < days * 24 * 6; i++) mock.timers.tick(10 * 60_000);
    delete process.env.KEEP_AWAKE;
    delete process.env.RENDER_EXTERNAL_URL;
    mock.restoreAll();
    mock.timers.reset();
    return visits;
  };
  assert.equal(visitsIn(undefined, 7).length, 5 * 13 * 6);
  assert.equal(visitsIn("always", 7).length, 7 * 24 * 6);
  assert.equal(visitsIn("no", 7).length, 0);
  assert.equal(visitsIn("always", 1)[0], "https://4dx.test/login");
});
