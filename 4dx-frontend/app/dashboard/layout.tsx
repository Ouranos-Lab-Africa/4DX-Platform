"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { replaceQuery } from "@/lib/url";
import { useKeepPlace } from "@/lib/keep-place";
import { trpc } from "@/lib/trpc";
import { useGoalUi, useMe, useTaskUi } from "@/lib/app-state";
import { NewTaskDialog, TaskDrawer } from "@/lib/components/tasks";
import { PhoneNav, type PhoneTab } from "@/lib/components/phone-nav";
import { SearchBar, useSearch } from "@/lib/components/search";
import { useSwipePages } from "@/lib/swipe";
import { InstallDialog, KeepReady, leave4dx, OfflineGate, SyncBar, useInstall } from "@/lib/offline/ui";
import { Film } from "@/lib/help/film";
import { Intro } from "@/lib/help/intro";
import { Practice } from "@/lib/help/practice";
import { HelpButton, TourOverlay, useTour } from "@/lib/help/tour";
import { GoalHistoryDialog, MeasureDetailDialog } from "@/lib/components/measures";
import { ORG_ROLE_LABEL, TEAM_ROLE_LABEL, fmtTime, timeAgo } from "@/lib/format";
import type { Me } from "@/lib/types";
import { Asker, Avatar, Button, cn, Icon, Menu, MenuItem, Modal, PageLoading, Toaster, useTuckedTitle } from "@/lib/ui";
import { Glide } from "@/lib/motion";

type NavItem = { href: string; label: string; icon: string; show: (me: Me) => boolean; also?: string };

const doesTasks = (me: Me) => !me.isAdmin || me.teams.length > 0;

const NAV: NavItem[] = [
  { href: "/dashboard", label: "Tasks", icon: "checklist", show: doesTasks },
  { href: "/dashboard/scoreboard", label: "Progress", icon: "trending_up", show: () => true },
  { href: "/dashboard/team", label: "Team", icon: "groups", show: (me) => me.teams.length > 0 || me.isOrgLeader, also: "/dashboard/meeting" },
  { href: "/dashboard/admin", label: "Admin", icon: "admin_panel_settings", show: (me) => me.isAdmin },
];

const OTHER_TITLES: Record<string, string> = { "/dashboard/meeting": "Weekly meeting", "/dashboard/guide": "How 4DX works", "/dashboard/settings": "Account settings" };

/** On the way to the sign-in page (lib/offline/sync.ts), so there's nothing to show. */
const signedOutError = (error: { data?: { code?: string } | null } | null) => error?.data?.code === "UNAUTHORIZED";

function roleSummary(me: Me) {
  if (me.orgRole && me.orgRole !== "MEMBER") return ORG_ROLE_LABEL[me.orgRole];
  const top = me.teams.find((t) => t.role === "LEAD") ?? me.teams.find((t) => t.role === "DEPUTY") ?? me.teams[0];
  return top ? `${TEAM_ROLE_LABEL[top.role]} · ${top.name}` : "Member";
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<PageLoading kind="app" />}>
      <OfflineGate>
        <Shell>{children}</Shell>
      </OfflineGate>
    </Suspense>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const { data: me, isLoading, error } = useMe();
  const openTask = useTaskUi((s) => s.openTask);
  const openNewTask = useTaskUi((s) => s.openNewTask);
  const openGoal = useGoalUi((s) => s.openGoal);

  // Asked for together with who's signed in, not after it.
  const utils = trpc.useUtils();
  useEffect(() => {
    if (window.location.pathname === "/dashboard") void utils.home.get.prefetch();
  }, [utils]);

  useKeepPlace();
  const searching = useSearch((s) => s.open);
  const tucked = useTuckedTitle((s) => s.title);
  const page = useRef<HTMLElement>(null);
  const isActive = (n: NavItem) => (n.href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(n.href) || Boolean(n.also && pathname.startsWith(n.also)));
  const nav = me ? NAV.filter((n) => n.show(me)) : [];
  const everyone = me?.isOrgLeader ? "all" : "team";
  const shortcuts: Record<string, PhoneTab["shortcuts"]> = {
    "/dashboard": [
      { label: "New task", icon: "add", go: () => openNewTask({}) },
      { label: "Finished tasks", icon: "task_alt", go: "/dashboard?show=done" },
      ...(me?.isOrgLeader || me?.managesATeam ? [{ label: "Who is stuck", icon: "front_hand", go: `/dashboard?who=${everyone}&show=stuck` }, { label: "Tasks I gave out", icon: "outbox", go: "/dashboard?who=given" }] : []),
    ],
    "/dashboard/team": [{ label: "Weekly meeting", icon: "event", go: "/dashboard/meeting" }],
    "/dashboard/admin": [
      { label: "People", icon: "person", go: "/dashboard/admin" },
      { label: "Teams", icon: "groups", go: "/dashboard/admin?tab=teams" },
      { label: "Connections", icon: "link", go: "/dashboard/admin?tab=connections" },
    ],
  };
  const tabs: PhoneTab[] = nav.map((n) => ({ href: n.href, label: n.label, icon: n.icon, active: isActive(n), shortcuts: shortcuts[n.href] ?? [] }));
  useSwipePages(page, tabs);
  useEffect(() => {
    const here = NAV.find((n) => n.href === pathname)?.label ?? OTHER_TITLES[pathname];
    const title = here ? `${here} · 4DX` : "4DX";
    const set = () => {
      if (document.title !== title) document.title = title;
    };
    set();
    // Next puts the app's own title back a moment after some page changes.
    const watch = new MutationObserver(set);
    watch.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => watch.disconnect();
  }, [pathname]);

  // Deep links from emails and other pages: ?task=<id>, ?goal=<id>, ?new=1
  const taskParam = params.get("task");
  const goalParam = params.get("goal");
  const newParam = params.get("new");
  useEffect(() => {
    if (!taskParam && !goalParam && !newParam) return;
    if (taskParam) openTask(taskParam);
    if (goalParam) openGoal(goalParam);
    if (newParam) openNewTask({});
    // Take it back out of the address, so a reload doesn't reopen it and the same link works twice.
    const rest = new URLSearchParams(params.toString());
    rest.delete("task");
    rest.delete("goal");
    rest.delete("new");
    replaceQuery(rest.size ? `${pathname}?${rest}` : pathname);
  }, [taskParam, goalParam, newParam, openTask, openGoal, openNewTask, params, pathname]);

  // "Show me" links in the Guide: ?help=1 starts the page's walkthrough once it has loaded.
  const helpParam = params.get("help");
  const pageKey = useTour((s) => s.pageKey);
  const startTour = useTour((s) => s.start);
  useEffect(() => {
    if (!helpParam || !me || !pageKey) return;
    let tries = 0;
    const id = setInterval(() => {
      const loading = document.querySelector("main [role=status]");
      if (loading && tries++ < 40) return;
      clearInterval(id);
      const rest = new URLSearchParams(window.location.search);
      rest.delete("help");
      replaceQuery(rest.size ? `${pathname}?${rest}` : pathname);
      startTour(pageKey, me);
    }, 200);
    return () => clearInterval(id);
  }, [helpParam, me, pageKey, pathname, startTour]);

  if (isLoading || signedOutError(error)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-page">
        <PageLoading kind="app" />
      </div>
    );
  }
  if (!me) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-page p-6 text-center text-sm text-zinc-600">
        Couldn&apos;t load your account. <button className="ml-1 underline" onClick={() => location.reload()}>Try again</button>
      </div>
    );
  }
  if (!me.org) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-page p-6 text-center">
        <p className="text-base font-medium text-zinc-900">You're not part of an organization yet.</p>
        <p className="text-sm text-zinc-500">Ask your Admin to add you.</p>
        <Button onClick={leave4dx}>Sign out</Button>
      </div>
    );
  }


  return (
    <div className="min-h-screen bg-page text-zinc-900">
      {/* Sidebar (desktop) */}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-60 flex-col border-r border-zinc-200 bg-white md:flex">
        <div className="flex h-16 items-center gap-2.5 px-5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-[13px] font-bold text-white">4DX</span>
          <span className="truncate text-sm font-semibold">{me.org.name}</span>
        </div>
        <nav data-tour="nav" className="relative isolate space-y-0.5 px-3 py-2">
          <Glide on={pathname} className="-z-10 rounded-lg bg-zinc-100" />
          {nav.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              data-on={isActive(n) || undefined}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                isActive(n) ? "text-zinc-900" : "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900",
              )}
            >
              <Icon name={n.icon} filled={isActive(n)} className="text-[20px]" />
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="flex-1" />
        {doesTasks(me) && (
          <div className="px-3 pb-3" data-tour="new-task">
            <Button variant="primary" icon="add" className="w-full" onClick={() => openNewTask({})}>
              New task
            </Button>
          </div>
        )}
        <div className="border-t border-zinc-100 p-3">
          <UserMenu me={me} />
        </div>
      </aside>

      {/* Top bar (mobile) */}
      <header className={cn("sticky top-0 flex h-14 items-center justify-between gap-2 border-b border-zinc-200 bg-white px-4 md:hidden", searching ? "z-30" : "z-20")}>
        <span className="flex min-w-0 items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-zinc-900 text-[11px] font-bold text-white">4DX</span>
          {/* The page's own title takes the company's place once it has scrolled away. */}
          <span className="relative h-5 min-w-0 flex-1 overflow-hidden text-sm font-semibold leading-5">
            <span aria-hidden={Boolean(tucked)} className={cn("block truncate transition-[translate,opacity] duration-200 motion-reduce:transition-none", tucked && "-translate-y-5 opacity-0")}>
              {me.org.name}
            </span>
            <span aria-hidden className={cn("block truncate transition-[translate,opacity] duration-200 motion-reduce:transition-none", tucked ? "-translate-y-5" : "opacity-0")}>
              {tucked}
            </span>
          </span>
        </span>
        <div className="flex shrink-0 items-center gap-1">
          {doesTasks(me) && <SearchBar compact />}
          <HelpButton compact />
          <Notifications />
          <UserMenu me={me} compact />
        </div>
      </header>

      <div className="md:pl-60">
        <div className="sticky top-0 z-20 hidden h-12 bg-page items-center justify-end gap-2 px-8 md:flex">
          {doesTasks(me) && <SearchBar />}
          <HelpButton />
          <Notifications />
        </div>
        <SyncBar />
        <MeetingBanner />
        <main ref={page} className="mx-auto max-w-6xl px-4 pb-32 pt-4 md:px-8 md:pb-12 md:pt-0">{children}</main>
      </div>

      {/* Bottom bar (mobile) */}
      <PhoneNav tabs={tabs} onNew={doesTasks(me) ? () => openNewTask({}) : undefined} hidden={searching} />

      <KeepReady me={me} />
      <InstallDialog />
      <TaskDrawer />
      <NewTaskDialog />
      <MeasureDetailDialog />
      <GoalHistoryDialog />
      <Film />
      <Intro />
      <Practice />
      <TourOverlay />
      <Asker />
      <Toaster />
    </div>
  );
}

function UserMenu({ me, compact }: { me: Me; compact?: boolean }) {
  const installed = useInstall((s) => s.installed);
  const router = useRouter();
  return (
    <Menu
      align={compact ? "right" : "left"}
      up={!compact}
      trigger={(toggle) =>
        compact ? (
          <button onClick={toggle} aria-label="Account">
            <Avatar name={me.name} />
          </button>
        ) : (
          <button onClick={toggle} className="flex w-full items-center gap-2.5 rounded-lg p-2 text-left hover:bg-zinc-50">
            <Avatar name={me.name} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{me.name}</span>
              <span className="block text-xs text-zinc-500">{roleSummary(me)}</span>
            </span>
            <Icon name="unfold_more" className="text-[18px] text-zinc-400" />
          </button>
        )
      }
    >
      {(close) => (
        <div>
          <div className="border-b border-zinc-100 px-3 py-2">
            <p className="text-sm font-medium">{me.name}</p>
            <p className="text-xs text-zinc-500">{me.email}</p>
          </div>
          <MenuItem icon="menu_book" onClick={() => { close(); router.push("/dashboard/guide"); }}>
            How 4DX works
          </MenuItem>
          <MenuItem icon="settings" onClick={() => { close(); router.push("/dashboard/settings"); }}>
            Account settings
          </MenuItem>
          {!installed && (
            <MenuItem icon="install_mobile" onClick={() => { close(); useInstall.setState({ open: true }); }}>
              Get the app
            </MenuItem>
          )}
          <MenuItem icon="logout" onClick={() => { close(); void leave4dx(); }}>
            Sign out
          </MenuItem>
        </div>
      )}
    </Menu>
  );
}

type Notice = { title: string; body?: string; link?: string; answered?: boolean; createdAt: Date | string };

/** Text with any web address in it made clickable, such as a meeting's call link. */
function WithLinks({ text }: { text: string }) {
  return text.split(/(https?:\/\/\S+)/).map((part, i) =>
    /^https?:\/\//.test(part) ? (
      <a key={i} href={part} target="_blank" rel="noreferrer" className="break-all font-medium text-zinc-900 underline underline-offset-2">
        {part}
      </a>
    ) : (
      part
    ),
  );
}

function Notifications() {
  const router = useRouter();
  const { openTask, closeTask } = useTaskUi();
  const { openGoal, closeGoal } = useGoalUi();
  const [reading, setReading] = useState<Notice | null>(null);
  const utils = trpc.useUtils();
  const { data: count } = trpc.notifications.getUnreadCount.useQuery(undefined, { refetchInterval: 30_000 });
  const { data: items } = trpc.notifications.recent.useQuery(undefined, { refetchInterval: 60_000 });
  const markRead = trpc.notifications.markRead.useMutation({ onSuccess: () => utils.notifications.invalidate() });
  const markAll = trpc.notifications.markAllRead.useMutation({ onSuccess: () => utils.notifications.invalidate() });

  /** A notification opens the very thing it's about. One that isn't about a task, goal, team or meeting opens on its own. */
  const open = (notice: Notice) => {
    closeTask();
    closeGoal();
    const url = new URL(notice.link ?? "/dashboard", window.location.origin);
    const task = url.searchParams.get("task");
    const goal = url.searchParams.get("goal");
    if (task) openTask(task);
    else if (goal) openGoal(goal, [`${notice.title} (${timeAgo(notice.createdAt)})`, notice.body].filter(Boolean).join("\n"));
    else if (url.pathname === "/dashboard") setReading(notice);
    else router.push(url.pathname + url.search);
  };

  return (
    <>
      <Menu
        trigger={(toggle) => (
          <button onClick={toggle} aria-label="Notifications" data-tour="bell" className="relative flex h-9 w-9 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900">
            <Icon name="notifications" className="text-[22px]" />
            {count && count.count > 0 ? (
              <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-snow">{count.count > 9 ? "9+" : count.count}</span>
            ) : null}
          </button>
        )}
      >
        {(close) => (
          <div className="w-[min(22rem,calc(100vw-2rem))]">
            <div className="flex items-center justify-between border-b border-zinc-100 px-3 py-2">
              <span className="text-sm font-semibold">Notifications</span>
              {count && count.count > 0 && (
                <button className="-my-1.5 -mr-1.5 rounded-md px-2 py-2 text-xs font-medium text-zinc-500 hover:text-zinc-900" onClick={() => markAll.mutate()}>
                  Mark all read
                </button>
              )}
            </div>
            <div className="max-h-96 overflow-y-auto">
              {!items?.length && <p className="px-3 py-6 text-center text-[13px] text-zinc-500">You're all caught up. New tasks and answers show up here.</p>}
              {items?.map((n) => {
                const payload = (n.payloadJson ?? {}) as { title?: string; body?: string; link?: string; answered?: boolean };
                const notice: Notice = { ...payload, title: payload.title ?? (n.type === "PASSWORD_CHANGED" ? "Your password was changed" : "Notification"), createdAt: n.createdAt };
                return (
                  <button
                    key={n.id}
                    onClick={() => {
                      if (!n.readAt) markRead.mutate({ notificationId: n.id });
                      close();
                      open(notice);
                    }}
                    className="flex w-full gap-2.5 border-b border-zinc-50 px-3 py-2.5 text-left hover:bg-zinc-50"
                  >
                    <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-sky-500")} />
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-[13px]", notice.answered ? "text-zinc-500" : "text-zinc-900")}>{notice.title}</span>
                      {notice.body && <span className="line-clamp-2 block whitespace-pre-line text-xs text-zinc-500">{notice.body}</span>}
                      <span className="block text-[11px] text-zinc-400">{timeAgo(n.createdAt)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </Menu>
      <Modal open={Boolean(reading)} onClose={() => setReading(null)} title={reading?.title ?? ""} footer={
          <>
            <Button onClick={() => setReading(null)}>Close</Button>
            <Button variant="primary" onClick={() => { setReading(null); router.push("/dashboard"); }}>
              See my tasks
            </Button>
          </>
        }
      >
        {reading?.body && (
          <p className="whitespace-pre-line text-sm text-zinc-700">
            <WithLinks text={reading.body} />
          </p>
        )}
        <p className="mt-2 text-[13px] text-zinc-500">{reading && timeAgo(reading.createdAt)}</p>
      </Modal>
    </>
  );
}

/** "Your weekly meeting is on — Join call" from 15 min before to 1 h after. */
function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => new Date().getTime());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date().getTime()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

function MeetingBanner() {
  const pathname = usePathname();
  const { data } = trpc.meetings.banner.useQuery(undefined, { refetchInterval: 60_000 });
  const now = useNow(30_000);
  // The meeting page has its own Join button.
  if (!data?.length || pathname.startsWith("/dashboard/meeting")) return null;
  return (
    <div className="mx-auto max-w-6xl space-y-2 px-4 pb-2 pt-3 md:px-8 md:pb-5 md:pt-1">
      {data.map((m) => {
        const startsIn = Math.round((new Date(m.startsAt).getTime() - now) / 60000);
        const when = m.live ? "is happening now" : startsIn > 0 ? `starts in ${startsIn} min (${fmtTime(m.startsAt)})` : `started at ${fmtTime(m.startsAt)}`;
        return (
          <div key={m.teamId ?? "leadership"} className="flex flex-wrap items-center gap-3 rounded-xl bg-zinc-900 px-4 py-3 text-white">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
            </span>
            <span className="min-w-0 flex-1 basis-48 text-sm">
              <span className="font-semibold">{m.name}</span> {when}. 
            </span>
            <div className="flex gap-2">
              {!m.guest && (
                <Link href={`/dashboard/meeting${m.teamId ? `?team=${m.teamId}` : "?scope=leadership"}`} className="rounded-lg px-3 py-1.5 text-[13px] font-medium text-zinc-300 hover:text-white">
                  Open meeting
                </Link>
              )}
              {m.link ? (
                <a href={m.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-[13px] font-semibold text-zinc-900 hover:bg-zinc-100">
                  <Icon name="videocam" className="text-[18px]" />
                  Join call
                </a>
              ) : (
                <span className="text-[13px] text-zinc-400">No call link set</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
