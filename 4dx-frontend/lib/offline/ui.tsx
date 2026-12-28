"use client";

import { useEffect, useState } from "react";
import { signOut } from "next-auth/react";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { create } from "zustand";
import { trpc } from "../trpc";
import type { Me } from "../types";
import { ask, Button, cn, Icon, Modal, PageLoading, Spinner } from "../ui";
import { kv } from "./db";
import { discard, forget, setUser, start, tryAgain, useSync } from "./sync";

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Waits until what's kept on the device has been read, which takes a moment, before showing the app. */
export function OfflineGate({ children }: { children: React.ReactNode }) {
  const client = useQueryClient();
  const ready = useSync((s) => s.ready);
  useEffect(() => void start(client), [client]);
  if (!ready)
    return (
      <div className="flex min-h-screen items-center justify-center bg-page">
        <PageLoading kind="app" />
      </div>
    );
  return children;
}

const PAGES = ["/dashboard", "/dashboard/people", "/dashboard/admin", "/dashboard/scoreboard", "/dashboard/team", "/dashboard/meeting", "/dashboard/guide", "/dashboard/settings"];
const REFRESH_MS = 15 * 60_000;
const TASKS_KEPT = 60;

/** Keeps the pages, and what this person is likely to need, ready for when there's no internet. */
export function KeepReady({ me }: { me: Me }) {
  const utils = trpc.useUtils();
  const online = useSync((s) => s.online);

  useEffect(() => void setUser(me.id), [me.id]);

  useEffect(() => {
    if (!online || !("serviceWorker" in navigator)) return;
    void (async () => {
      const build = process.env.NEXT_PUBLIC_BUILD;
      const { active } = await navigator.serviceWorker.ready;
      if ((await kv.get("pages")) === build) return;
      const channel = new MessageChannel();
      channel.port1.onmessage = (e) => e.data?.ok && void kv.set("pages", build);
      active?.postMessage({ type: "keep", pages: PAGES }, [channel.port2]);
    })();
  }, [online]);

  useEffect(() => {
    if (!online) return;
    const get = async () => {
      const fresh = { staleTime: 60_000 };
      const others = me.isOrgLeader ? ("all" as const) : me.managesATeam ? ("team" as const) : null;
      void utils.people.list.prefetch(undefined, fresh);
      void utils.tasks.linkableLeadMeasures.prefetch({ assigneeId: me.id }, fresh);
      void utils.tasks.linkableGoals.prefetch({ assigneeId: me.id }, fresh);
      void utils.tasks.list.prefetch({ view: "mine", showDone: true }, fresh);
      if (others) {
        void utils.tasks.list.prefetch({ view: others, showDone: false }, fresh);
        void utils.tasks.list.prefetch({ view: "sent", showDone: false }, fresh);
      }
      if (me.isOrgLeader || me.leadsATeam) void utils.scoreboard.org.prefetch({ weeksAgo: 0 }, fresh);
      for (const team of me.teams) {
        void utils.scoreboard.team.prefetch({ teamId: team.id, weeksAgo: 0 }, fresh);
        void utils.teams.get.prefetch({ teamId: team.id }, fresh);
        void utils.meetings.get.prefetch({ teamId: team.id }, fresh);
      }
      if (me.isOrgLeader) void utils.meetings.get.prefetch({ teamId: null }, fresh);
      const home = await utils.home.get.ensureData().catch(() => null);
      for (const task of home?.tasks.slice(0, TASKS_KEPT) ?? []) void utils.tasks.get.prefetch({ id: task.id }, { staleTime: REFRESH_MS });
    };
    const first = setTimeout(get, 2500);
    const again = setInterval(get, REFRESH_MS);
    return () => {
      clearTimeout(first);
      clearInterval(again);
    };
  }, [me, online, utils]);

  return null;
}

const SLOW_MS = 4000;
/** True once answers have been awaited for a while, as when the free server is still waking up. */
function useSlow(on: boolean) {
  const busy = useIsFetching() > 0 && on;
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) return setSlow(false);
    const id = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(id);
  }, [busy]);
  return slow;
}

/** One line at the top while something is different from normal. Nothing at all otherwise. */
export function SyncBar() {
  const { online, sending, waiting, refused } = useSync();
  const [looking, setLooking] = useState(false);
  const saving = online && sending && waiting.length > 0;
  const slow = useSlow(online && !saving);
  return (
    <div role="status" aria-label="Connection" className="empty:hidden md:mb-5">
      {!online && (
        <p className="flex items-center justify-center gap-2 bg-amber-400 px-4 py-2 text-center text-[13px] font-medium text-amber-950">
          <Icon name="cloud_off" className="text-[18px]" />
          {navigator.onLine ? "Connecting to 4DX." : "You're offline."}{" "}
          {waiting.length === 0 ? "Keep working, and it will be saved when you're back." : `${plural(waiting.length, "change")} on this device will be saved when you're back.`}
        </p>
      )}
      {slow && (
        <p className="flex items-center justify-center gap-2 bg-zinc-200 px-4 py-2 text-center text-[13px] font-medium text-zinc-800">
          <Spinner className="h-3.5 w-3.5" />
          Getting the latest. What you see may be a little old.
        </p>
      )}
      {saving && (
        <p className="flex items-center justify-center gap-2 bg-zinc-200 px-4 py-2 text-[13px] font-medium text-zinc-800">
          <Spinner className="h-3.5 w-3.5" />
          Saving {plural(waiting.length, "change")}…
        </p>
      )}
      {refused.length > 0 && (
        <button onClick={() => setLooking(true)} className="flex w-full items-center justify-center gap-2 bg-red-700 px-4 py-2 text-[13px] font-medium text-snow hover:bg-red-800">
          <Icon name="error" className="text-[18px]" />
          {`${plural(refused.length, "change")} couldn't be saved.`}
          <span className="underline underline-offset-2">See why</span>
        </button>
      )}
      <Modal open={looking && refused.length > 0} onClose={() => setLooking(false)} title="These weren't saved" savesAsYouGo footer={<Button onClick={() => setLooking(false)}>Close</Button>}>
        <p className="text-sm text-zinc-600">You made these while you were offline. Something had changed by the time you were back.</p>
        <ul className="mt-3 divide-y divide-zinc-100">
          {refused.map((c) => (
            <li key={c.id} className="py-3">
              <p className="text-sm font-medium text-zinc-900">{c.label}</p>
              <p className="text-[13px] text-red-700">{c.refused}</p>
              <div className="mt-2 flex gap-2">
                <Button size="sm" onClick={() => void tryAgain(c)}>
                  Try again
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void discard(c)}>
                  Forget it
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </Modal>
    </div>
  );
}

/** A small mark on a task whose latest change is only on this device so far. */
export function WaitingMark({ taskId }: { taskId: string }) {
  const waiting = useSync((s) => s.waiting.some((c) => c.taskId === taskId));
  if (!waiting) return null;
  return (
    <span className="inline-flex items-center gap-1 text-amber-800" title="Saved on this device. It will be sent when you're back online.">
      <Icon name="cloud_upload" className="text-[15px]" />
      Not sent yet
    </span>
  );
}

export async function leave4dx() {
  const { online, waiting } = useSync.getState();
  if (!online) {
    await ask({ title: "You need internet to sign out", body: "Close 4DX instead, or sign out when you're connected.", yes: "OK", no: "Close" });
    return;
  }
  if (waiting.length > 0 && !(await ask({ title: "Sign out now?", body: `${plural(waiting.length, "change")} on this device hasn't been sent yet. It will be sent the next time you sign in here.`, yes: "Sign out" }))) return;
  await forget();
  await signOut({ callbackUrl: "/login" });
}

// ─── Installing ─────────────────────────────────────────────────────────────

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
export const useInstall = create<{ event: InstallEvent | null; installed: boolean; open: boolean }>(() => ({ event: null, installed: false, open: false }));

/** Has to be listening from the very start: the browser only offers once. */
export function watchInstall() {
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  if (standalone) useInstall.setState({ installed: true });
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    useInstall.setState({ event: e as InstallEvent });
  });
  window.addEventListener("appinstalled", () => useInstall.setState({ installed: true, event: null, open: false }));
  if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") void navigator.serviceWorker.register("/sw.js").catch(() => {});
  // This opened from the copy on the device, and 4DX has changed since. Starting again shows the new one. Not once someone is busy.
  navigator.serviceWorker?.addEventListener("message", (e) => {
    const busy = performance.now() > 10_000 || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? "") || document.querySelector("[role=dialog]");
    if (e.data?.type !== "changed" || busy || Number(sessionStorage.getItem("4dx.restarted")) > Date.now() - 60_000) return;
    sessionStorage.setItem("4dx.restarted", String(Date.now()));
    window.location.reload();
  });
  navigator.serviceWorker?.controller?.postMessage({ type: "changed?" });
}

function device() {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "iphone";
  if (/Android/.test(ua)) return "android";
  if (/Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrom|Edg/.test(ua)) return "mac";
  return "computer";
}

const STEPS = {
  iphone: ["Open 4DX in Safari.", "Press the Share button (a square with an arrow).", "Press “Add to Home Screen”, then Add."],
  android: ["Open 4DX in Chrome.", "Press the three dots at the top.", "Press “Install app” or “Add to Home screen”."],
  mac: ["In Safari, press File at the top of the screen.", "Press “Add to Dock”."],
  computer: ["Open 4DX in Chrome or Edge.", "Look at the right end of the address bar, where 4DX's address is.", "Press the small install button there, then Install."],
};

export function InstallSteps() {
  const { event, installed } = useInstall();
  const [kind, setKind] = useState<keyof typeof STEPS | null>(null);
  // Only known in the browser.
  useEffect(() => setKind(device()), []);
  if (installed) return <p className="text-sm text-zinc-700">You&apos;re already using the 4DX app on this device.</p>;
  if (event)
    return (
      <Button
        variant="primary"
        icon="download"
        onClick={async () => {
          await event.prompt();
          await event.userChoice;
          // The browser lets each offer be used once.
          useInstall.setState({ event: null, open: false });
        }}
      >
        Install 4DX
      </Button>
    );
  return (
    <ol className={cn("list-decimal space-y-1 pl-5 text-sm text-zinc-700", !kind && "invisible")}>
      {STEPS[kind ?? "computer"].map((s) => (
        <li key={s}>{s}</li>
      ))}
    </ol>
  );
}

export function InstallDialog() {
  const open = useInstall((s) => s.open);
  const close = () => useInstall.setState({ open: false });
  return (
    <Modal open={open} onClose={close} title="Get the 4DX app" footer={<Button onClick={close}>Close</Button>}>
      <p className="mb-4 text-sm text-zinc-600">4DX gets its own icon on this device and opens like any other app. It also works without internet.</p>
      <InstallSteps />
    </Modal>
  );
}
