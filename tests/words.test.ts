import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { TOURS, type TourStep } from "../4dx-frontend/lib/help/tours";

/** Help has to make sense to someone who has never seen the app, so keep it at about a third-grade level. */
const MAX_GRADE = 3.5;
const MAX_WORDS = 17;

const people = [
  { isOrgLeader: false, managesATeam: false, leadsATeam: false, isAdmin: false, teams: [{}] },
  { isOrgLeader: false, managesATeam: true, leadsATeam: true, isAdmin: false, teams: [{}] },
  { isOrgLeader: true, managesATeam: false, leadsATeam: false, isAdmin: false, teams: [] },
];

function syllables(word: string) {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (w.length <= 3) return 1;
  return Math.max(1, (w.replace(/(?:[^laeiouy]es|[^dt]ed|[^l]e)$/, (m) => m[0]).match(/[aeiouy]+/g) ?? []).length);
}
const sentences = (text: string) => text.split(/(?<=[.?!])”?\s+|\n/).map((s) => s.trim()).filter((s) => /[a-z]/i.test(s));
const words = (s: string) => s.match(/[A-Za-z']+/g) ?? [];
/** Flesch–Kincaid grade level. */
export function grade(text: string) {
  const s = sentences(text);
  const w = s.flatMap(words);
  return 0.39 * (w.length / s.length) + 11.8 * (w.reduce((n, x) => n + syllables(x), 0) / w.length) - 15.59;
}

function check(name: string, text: string) {
  const g = grade(text);
  assert.ok(g <= MAX_GRADE, `${name} reads at grade ${g.toFixed(1)}`);
  for (const s of sentences(text)) assert.ok(words(s).length <= MAX_WORDS, `${name}: too long: “${s}”`);
}

test("walkthroughs are easy to read, for everyone who sees them", () => {
  for (const [key, tour] of Object.entries(TOURS)) {
    for (const me of people) {
      const text = (tour.steps as TourStep[]).map((s) => [`${s.title}.`, typeof s.body === "function" ? s.body(me as never) : s.body, s.example ?? "", s.absent ?? ""].join("\n")).join("\n");
      check(key, text);
    }
  }
});

test("the story and the guide are easy to read", () => {
  const strings = (file: string, from: string, to: string) => {
    const s = readFileSync(new URL(`../4dx-frontend/${file}`, import.meta.url), "utf8");
    return [...s.slice(s.indexOf(from), s.indexOf(to)).matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]).filter((x) => / .+[.?]$/.test(x)).join("\n");
  };
  check("story", strings("lib/help/intro.tsx", "function yourPart", "export function Intro"));
  check("guide", strings("app/dashboard/guide/page.tsx", "const DOES", "const WHO"));
});
