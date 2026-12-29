import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { startKeepingAwake } from "../server/keepAwake";

test("the site visits itself every 10 minutes, all day and all night, unless it's told not to", () => {
  mock.timers.enable({ apis: ["setInterval"] });
  const visits: string[] = [];
  mock.method(globalThis, "fetch", async (url: string) => (visits.push(url), new Response("")));
  process.env.RENDER_EXTERNAL_URL = "https://4dx.test";
  process.env.KEEP_AWAKE = "no";
  startKeepingAwake();
  mock.timers.tick(60 * 60_000);
  assert.equal(visits.length, 0);
  delete process.env.KEEP_AWAKE;
  startKeepingAwake();
  for (let i = 0; i < 24 * 6; i++) mock.timers.tick(10 * 60_000);
  assert.equal(visits.length, 24 * 6);
  assert.equal(visits[0], "https://4dx.test/login");
  delete process.env.RENDER_EXTERNAL_URL;
  mock.restoreAll();
  mock.timers.reset();
});
