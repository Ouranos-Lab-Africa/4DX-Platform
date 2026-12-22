"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import type { Me } from "../types";
import { Button, Card, cn, Icon, IconButton } from "../ui";
import { useTour } from "./tour";

const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Shown to each person on this browser until they dismiss it. */
export function WelcomeCard({ me, className }: { me: Me; className?: string }) {
  const { pageKey, start } = useTour();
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
      <Icon name="waving_hand" className="text-[26px] text-zinc-500" />
      <div className="min-w-56 flex-1">
        <p className="text-sm font-semibold text-zinc-900">New here?</p>
        <p className="text-[13px] text-zinc-600">See how 4DX works in two minutes, or press Help on any page.</p>
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" onClick={() => pageKey && start(pageKey, me)}>
          Show me around
        </Button>
        <Link href="/dashboard/guide" className="inline-flex h-8 items-center rounded-lg bg-zinc-900 px-3 text-[13px] font-medium text-white hover:bg-zinc-700">
          How it works
        </Link>
        <IconButton icon="close" label="Don't show this again" onClick={dismiss} />
      </div>
    </Card>
  );
}
