/** What the search boxes match.   Run: npm test */
import { test } from "node:test";
import assert from "node:assert/strict";
import { dateWords, findIn, match, nearly } from "../server/find";

const person = (name: string, email: string, facts: string[]) => ({ text: [name, email], facts });
const ada = person("Adaeze Nwachukwu", "adaeze@team.co", ["Member", "Team Lead", "Sales Team Lead", "12 unfinished tasks", ...dateWords("2026-12-27T10:00:00Z", "Africa/Lagos")]);
const bola = person("Bola Adé", "bola.ade@team.co", ["Member", "Support Member", "1 unfinished task", ...dateWords("2026-02-03T10:00:00Z", "Africa/Lagos")]);
const all = [ada, bola];
const names = (q: string) => findIn(all, q, (p) => p).map((h) => h.item.text[0]);

test("any piece of a name or an email", () => {
  assert.deepEqual(names("chuk"), ["Adaeze Nwachukwu"]);
  assert.deepEqual(names("bola.ade@"), ["Bola Adé"]);
  assert.deepEqual(names("ADE bola"), ["Bola Adé"]);
});
test("roles, teams, dates and numbers", () => {
  assert.deepEqual(names("team lead"), ["Adaeze Nwachukwu"]);
  assert.deepEqual(names("sales lead"), ["Adaeze Nwachukwu"]);
  assert.deepEqual(names("support"), ["Bola Adé"]);
  for (const q of ["27 dec", "dec 27", "27 December 2026", "27/12/2026", "2026-12-27", "sunday", "12 tasks"]) assert.deepEqual(names(q).slice(0, 1), q === "12 tasks" ? [] : ["Adaeze Nwachukwu"], q);
  assert.deepEqual(names("12 unfinished"), ["Adaeze Nwachukwu"]);
  assert.deepEqual(names("1 unfinished"), ["Bola Adé"]);
});
test("a spelling slip still finds them, but only when nothing matches as typed", () => {
  assert.deepEqual(names("adaeez"), ["Adaeze Nwachukwu"]);
  assert.deepEqual(names("bloa"), ["Bola Adé"]);
  assert.deepEqual(names("zzzz"), []);
  assert.ok(!nearly("ade", "add"));
});
test("a name that starts with it comes first", () => {
  assert.equal(match("bola", bola), 5);
  assert.equal(match("ade", ada), 0);
  assert.equal(match("ad", ada), 5);
});
