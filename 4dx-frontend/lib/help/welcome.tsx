"use client";

import { useSyncExternalStore } from "react";
import type { Me } from "../types";
import { Button, Card, cn, Icon, IconButton } from "../ui";
import { openFilm } from "./film";

const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Shown to each person on this browser until they dismiss it. */
export function WelcomeCard({ me, className }: { me: Me; className?: string }) {
  const key = `4dx.welcomed.${me.id}`;
  const seen = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(key) === "1";
      } catch {
        return true;
      }
    },
    () => true,
  );
  if (seen) return null;
  const dismiss = () => {
    try {
      localStorage.setItem(key, "1");
    } catch {}
    listeners.forEach((l) => l());
  };
  return (
    <Card className={cn("flex flex-wrap items-center gap-x-4 gap-y-3 p-5", className)}>
      <Icon name="waving_hand" className="text-[26px] text-amber-500" />
      <div className="min-w-56 flex-1">
        <p className="text-sm font-semibold text-zinc-900">New here?</p>
        <p className="max-w-[65ch] text-[13px] text-zinc-600">Watch a 3-minute video on how 4DX works. Then try it on a pretend screen, where you can't break anything.</p>
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="primary" icon="play_arrow" lean onClick={() => openFilm()}>
          Start here
        </Button>
        <IconButton icon="close" label="Don't show this again" onClick={dismiss} />
      </div>
    </Card>
  );
}
