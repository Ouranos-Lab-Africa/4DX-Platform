// Writes scenes.json: every lesson's screens, as the app draws them, for film.html.
import { writeFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LESSONS } from "../../4dx-frontend/lib/help/lessons";
import { Screen } from "../../4dx-frontend/lib/help/practice";

const out = Object.fromEntries(
  Object.entries(LESSONS).map(([key, l]) => [key, { title: l.title, about: l.about, quiz: l.quiz, screens: l.steps.map((s) => renderToStaticMarkup(createElement(Screen, { scene: s.scene }))) }]),
);
writeFileSync(process.argv[2] ?? "scenes.json", JSON.stringify(out));
