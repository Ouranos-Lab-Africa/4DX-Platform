import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import * as guide from "../4dx-frontend/lib/help/guide";
import { LESSONS, MORE, PATHS } from "../4dx-frontend/lib/help/lessons";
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

function check(name: string, text: string, max = MAX_GRADE) {
  const g = grade(text);
  assert.ok(g <= max, `${name} reads at grade ${g.toFixed(1)}`);
  assert.deepEqual(sentences(text).filter((s) => words(s).length > MAX_WORDS), [], `${name}: too long`);
}

test("walkthroughs are easy to read, for everyone who sees them", () => {
  for (const [key, tour] of Object.entries(TOURS)) {
    for (const me of people) {
      const text = (tour.steps as TourStep[]).map((s) => [`${s.title}.`, typeof s.body === "function" ? s.body(me as never) : s.body, s.example ?? "", s.absent ?? ""].join("\n")).join("\n");
      check(key, text);
    }
  }
});

/** Every text in a piece of guide, but not ids, icons and links. */
function texts(x: unknown, key = ""): string[] {
  if (typeof x === "string") return ["icon", "href", "lesson", "for", "tone", "look", "page", "health", "colour", "badge", "label", "value"].includes(key) || !/ /.test(x) ? [] : [/[.?!”]$/.test(x) ? x : `${x}.`];
  if (Array.isArray(x)) return x.flatMap((y) => texts(y, key));
  return x && typeof x === "object" ? Object.entries(x).flatMap(([k, y]) => texts(y, k)) : [];
}

test("the story is easy to read", () => {
  const s = readFileSync(new URL("../4dx-frontend/lib/help/intro.tsx", import.meta.url), "utf8");
  const strings = [...s.slice(s.indexOf("function yourPart"), s.indexOf("export function Intro")).matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
  check("story", strings.filter((x) => / .+[.?]$/.test(x)).join("\n"));
});

test("every question in the guide has a video and a practice", () => {
  for (const g of guide.HOWTO) for (const h of g.items) assert.ok(h.lesson || h.film, h.q);
});

test("every part of the guide is easy to read", () => {
  for (const g of guide.HOWTO) for (const h of g.items) check(h.q, texts(h).join("\n"), 5);
  for (const p of guide.PROBLEMS) check(p.q, `${p.q}.\n${p.a}`, 5);
  for (const [name, part] of Object.entries(guide)) check(name, texts(part).join("\n"));
});

test("lessons are easy to read, and ask for one thing at a time", () => {
  for (const [key, lesson] of Object.entries(LESSONS)) {
    check(key, [lesson.about, lesson.learned, lesson.quiz.ask, `${lesson.quiz.right}.`, `${lesson.quiz.wrong}.`, lesson.quiz.because, ...lesson.steps.flatMap((s) => [s.say, "why" in s ? s.why : ""])].join("\n"));
    for (const s of lesson.steps) {
      const n = (JSON.stringify(s.scene).match(/"press[A-Za-z]*":(true|"\w+")/g) ?? []).length;
      assert.ok(n <= 1, `${key}: “${s.say}” has ${n} things to press`);
      if (/\bPress (“|the box|her|the line|the task|the circle|the green|the bell|the first|it\b)/.test(s.say) && !/later|need to|when you/i.test(s.say)) assert.equal(n, 1, `${key}: “${s.say}” has nothing to press`);
    }
  }
  // Every lesson has its video, picture and captions.
  for (const key of Object.keys(LESSONS)) for (const end of ["mp4", "jpg", "vtt"]) assert.ok(existsSync(new URL(`../4dx-frontend/public/film/lessons/${key}.${end}`, import.meta.url)), `${key}.${end}`);
  for (const list of [...Object.values(PATHS), ...Object.values(MORE)]) for (const k of list) assert.ok(k in LESSONS);
  for (const role of Object.keys(PATHS) as (keyof typeof PATHS)[]) assert.equal(new Set([...PATHS[role], ...MORE[role]]).size, PATHS[role].length + MORE[role].length, `${role} has a lesson twice`);
});

test("button names in the guide and lessons are the ones in the app", () => {
  const dir = fileURLToPath(new URL("../4dx-frontend/", import.meta.url));
  const files = ["app", "lib"].flatMap((d) => readdirSync(join(dir, d), { recursive: true, encoding: "utf8" }).map((f) => join(dir, d, f))).filter((f) => /\.[jt]sx?$/.test(f) && !/lib.help/.test(f));
  const app = files.map((f) => readFileSync(f, "utf8")).join("\n").replaceAll("&apos;", "'").replaceAll("&amp;", "&");
  /** Things people type or read, not buttons. */
  const said = /cables|^“Open Office”$|going on|Add someone to|Ngozi|firewall|network map|router|\+1 device|first day|Add steps|bank online|fix problems in|push-ups|Get fit|The 4 Disc|late|password|What you do|Take me there|Practice this|devices”|steps”|Add a task”|Bola Ade|My team|Tomorrow|Friday/i;
  const missing = new Set<string>();
  const quotes = (t: string) => [...t.matchAll(/“[^”]+”/g)].map((m) => m[0]);
  const labels: string[] = [];
  for (const l of Object.values(LESSONS)) for (const s of l.steps) for (const m of JSON.stringify(s.scene).matchAll(/"label":"([^"]+)","(?:icon|look|press)|\{"label":"([^"]+)"\}/g)) labels.push(`“${m[1] ?? m[2]}”`);
  for (const q of [...quotes(JSON.stringify(guide)), ...quotes(JSON.stringify(LESSONS)), ...labels]) {
    const text = q.slice(1, -1).replace(/[.,?]$/, "");
    if (!said.test(q) && !/^(Add \d|\d\.)/.test(text) && !app.includes(text)) missing.add(text);
  }
  assert.deepEqual([...missing], []);
});
