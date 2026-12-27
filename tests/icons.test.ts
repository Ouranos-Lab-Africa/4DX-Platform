import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(p) ? [p] : [];
  });

test("every icon used is in the small icon font (if not, run scripts/icons.py)", () => {
  const css = readFileSync("4dx-frontend/app/fonts/icons.css", "utf8");
  const inside = new Set(css.match(/Icons inside: (.*?) \*\//)![1].split(", "));
  const missing = new Set<string>();
  for (const f of [...files("4dx-frontend/app"), ...files("4dx-frontend/lib")]) {
    const src = readFileSync(f, "utf8");
    const names = [
      ...[...src.matchAll(/\bicon(?:=|: ?)"([a-z0-9_]+)"/g)].map((m) => m[1]),
      ...[...src.matchAll(/<Icon\b[^>]*?name=(?:"([a-z0-9_]+)"|\{([^}]*)\})/g)].flatMap((m) =>
        m[1] ? [m[1]] : [...m[2].matchAll(/[?:] ?"([a-z0-9_]+)"/g)].map((x) => x[1])),
    ];
    for (const n of names) if (!inside.has(n)) missing.add(n);
  }
  assert.deepEqual([...missing], []);
});
