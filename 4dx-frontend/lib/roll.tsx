"use client";

import { useState } from "react";
import { cn } from "./ui";

const digits = (s: string) => Number(s.replace(/[^\d.-]/g, "")) || 0;

/**
 * A number that rolls to its new value when it changes, and just shows it otherwise.
 * Only the figures that changed move: up when it grew, down when it shrank.
 * The old figure is drawn by the stylesheet, so copying the text or a screen reader only gets the new one.
 */
export function Num({ children }: { children: string }) {
  const [shown, setShown] = useState({ now: children, was: null as string | null, turn: 0 });
  if (shown.now !== children) setShown({ now: children, was: shown.now, turn: shown.turn + 1 });
  if (shown.was === null) return <>{children}</>;
  const was = shown.was.padStart(children.length).slice(-children.length);
  const down = digits(children) < digits(shown.was);
  return (
    <span key={shown.turn} className="roll">
      {[...children].map((c, i) => (c === was[i] ? c : <span key={i} data-was={was[i]} className={cn("roll-one", down && "roll-down")} style={{ animationDelay: `${(children.length - 1 - i) * 35}ms` }}>{c}</span>))}
    </span>
  );
}
