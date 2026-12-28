/**
 * How every search box decides what matches. Used by the server and by the pages.
 *
 * `text` is what people know a thing by (a name, a title, an email): any piece of it matches.
 * `facts` are short labels about it ("Team Lead", "3 unfinished tasks", "27 Dec 2026"): these
 * match from the start of a word, so "on" doesn't find everyone with a date in October.
 */
export type Findable = { text: (string | null | undefined)[]; facts?: (string | null | undefined)[] };

/** Small letters, no accents, one kind of quote, single spaces. */
export const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[^\p{L}\p{N}@.'/_+-]+/gu, " ")
    .replace(/ +/g, " ")
    .trim();

/** "12 tasks", "27 dec", "dec 27": a number means nothing without the word beside it. */
function units(q: string) {
  const words = q.split(" ");
  const out: string[][] = [];
  for (let i = 0; i < words.length; i++) {
    const next = words[i + 1];
    if (next && /^\d+$/.test(words[i]) !== /^\d+$/.test(next) && (/^\d+$/.test(words[i]) || i === words.length - 2)) {
      out.push([`${words[i]} ${next}`, `${next} ${words[i]}`]);
      i++;
    } else out.push([words[i]]);
  }
  return out;
}

/** At the start of a word. A number has to be the whole number: "1" isn't "12". */
function startsAWord(field: string, bit: string) {
  for (let at = field.indexOf(bit); at >= 0; at = field.indexOf(bit, at + 1)) {
    const before = at === 0 || /[^\p{L}\p{N}]/u.test(field[at - 1]);
    const after = !/\d$/.test(bit) || !/\d/.test(field[at + bit.length] ?? "");
    if (before && after) return true;
  }
  return false;
}

/** One letter wrong, missing, extra or swapped (two in long words). */
export function nearly(typed: string, word: string) {
  const max = typed.length >= 8 ? 2 : typed.length >= 4 ? 1 : 0;
  if (!max) return typed === word;
  if (Math.abs(typed.length - word.length) > max) word = word.slice(0, typed.length);
  if (Math.abs(typed.length - word.length) > max) return false;
  let before: number[] = [];
  let row = Array.from({ length: word.length + 1 }, (_, i) => i);
  for (let i = 1; i <= typed.length; i++) {
    const next = [i];
    for (let j = 1; j <= word.length; j++) {
      const same = typed[i - 1] === word[j - 1];
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && typed[i - 1] === word[j - 2] && typed[i - 2] === word[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
    }
    before = row;
    row = next;
  }
  return row[word.length] <= max;
}

/** 0 = no match. 5 = starts with it, 4 = says exactly that, 3 = has every word, 1 = a likely spelling slip. */
export function match(q: string, thing: Findable): number {
  const want = plain(q);
  if (!want) return 5;
  const text = thing.text.filter(Boolean).map((t) => plain(t!));
  const facts = (thing.facts ?? []).filter(Boolean).map((t) => plain(t!));
  const has = (bit: string) => text.some((t) => (/^\d+$/.test(bit) ? startsAWord(t, bit) : t.includes(bit))) || facts.some((f) => startsAWord(f, bit));
  if (text[0]?.startsWith(want)) return 5;
  if (has(want)) return 4;
  const parts = units(want);
  if (parts.every((ways) => ways.some(has))) return 3;
  const known = [...text, ...facts].flatMap((t) => t.split(/[^\p{L}\p{N}']+/u)).filter(Boolean);
  const close = parts.every((ways) => ways.some(has) || (ways.length === 1 && !/\d/.test(ways[0]) && known.some((k) => nearly(ways[0], k))));
  return close ? 1 : 0;
}

/** The best matches first. Likely spelling slips only when nothing matches as typed. */
export function findIn<T>(list: T[], q: string, of: (item: T) => Findable): { item: T; score: number }[] {
  const hits = list.map((item) => ({ item, score: match(q, of(item)) })).filter((h) => h.score > 0);
  const sure = hits.filter((h) => h.score > 1);
  return (sure.length ? sure : hits).sort((a, b) => b.score - a.score);
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Every way someone may type a date. */
export function dateWords(date: Date | string | null | undefined, timeZone?: string): string[] {
  if (!date) return [];
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "numeric", day: "numeric", weekday: "long" }).formatToParts(new Date(date)).map((x) => [x.type, x.value]));
  const [y, m, d] = [Number(p.year), Number(p.month), Number(p.day)];
  const two = (n: number) => String(n).padStart(2, "0");
  return [`${d} ${MONTHS[m - 1]} ${y}`, `${MONTHS[m - 1]} ${y}`, `${two(d)}/${two(m)}/${y}`, `${d}/${m}/${y}`, `${y}-${two(m)}-${two(d)}`, p.weekday];
}

/** What a word could mean as a time: a month, a weekday. For asking the database. */
export const monthOf = (word: string) => (word.length < 3 ? -1 : MONTHS.findIndex((m) => m.toLowerCase().startsWith(word)));
export const weekdayName = (day: number | null | undefined) => (day == null ? null : DAYS[day]);
