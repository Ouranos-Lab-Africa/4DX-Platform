"use client";

import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import { useSync } from "./offline/sync";
import { trpc, wasHeld } from "./trpc";
import type { Me } from "./types";
import { toast } from "./ui";

export function useMe() {
  return trpc.auth.me.useQuery(undefined, { staleTime: 60_000, refetchInterval: false });
}

/** Re-fetch everything after a change: lists, scoreboard, My Week all stay in sync. */
export function useRefresh() {
  const utils = trpc.useUtils();
  return () => utils.invalidate();
}

/**
 * What's on screen doesn't need to wait in the bell: notifications about it count as read,
 * however the person got here. Pass null until it has loaded. The link is the one the notification carries.
 */
export function useSeen(link: string | null) {
  const utils = trpc.useUtils();
  const online = useSync((s) => s.online);
  const { data: unread } = trpc.notifications.getUnreadCount.useQuery();
  const count = unread?.count ?? 0;
  const { mutate } = trpc.notifications.seen.useMutation({
    onSuccess: ({ count }) => {
      if (count === 0) return;
      void utils.notifications.invalidate();
      // What the notification was about may be newer than what's on screen.
      void utils.tasks.get.invalidate();
    },
  });
  useEffect(() => {
    if (!link || !online || count === 0) return;
    const look = () => document.visibilityState === "visible" && mutate({ link });
    look();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [link, online, count, mutate]);
}

/** Standard success/error handling for a mutation. */
export function useAction() {
  const refresh = useRefresh();
  return {
    onSuccess: (message?: string) => {
      refresh();
      if (wasHeld()) toast("Saved on this device. It will be sent when you're back online");
      else if (message) toast(message);
    },
    onError: (error: { message: string }) => toast(error.message, "error"),
  };
}

// ─── Task drawer + new-task dialog (global, opened from anywhere) ───────────

export type NewTaskDefaults = {
  assigneeId?: string;
  leadMeasureId?: string;
  wigId?: string;
  parentTaskId?: string;
  parentTitle?: string;
};

export const useTaskUi = create<{
  taskId: string | null;
  newTask: NewTaskDefaults | null;
  openTask: (id: string) => void;
  closeTask: () => void;
  openNewTask: (defaults?: NewTaskDefaults) => void;
  closeNewTask: () => void;
}>((set) => ({
  taskId: null,
  newTask: null,
  openTask: (id) => set({ taskId: id }),
  closeTask: () => set({ taskId: null }),
  openNewTask: (defaults = {}) => set({ newTask: defaults }),
  closeNewTask: () => set({ newTask: null }),
}));

// ─── "What makes up this number?" (global) ─────────────────────────────────

export type MeasureDetail = { leadMeasureId: string; weeksAgo?: number; userId?: string; userName?: string };

export const useMeasureUi = create<{ detail: MeasureDetail | null; openMeasure: (d: MeasureDetail) => void; closeMeasure: () => void }>((set) => ({
  detail: null,
  openMeasure: (detail) => set({ detail }),
  closeMeasure: () => set({ detail: null }),
}));

/** "What moved this goal's number?" (global) */
export const useGoalUi = create<{ goalId: string | null; note: string | null; openGoal: (id: string, note?: string) => void; closeGoal: () => void }>((set) => ({
  goalId: null,
  /** Why it was opened, when a notification led here. */
  note: null,
  openGoal: (goalId, note) => set({ goalId, note: note ?? null }),
  closeGoal: () => set({ goalId: null, note: null }),
}));

// ─── Active team ────────────────────────────────────────────────────────────

const TEAM_KEY = "4dx.activeTeam";

/**
 * Which team the team pages show. Order of preference: ?team= in the URL,
 * the last team picked, the first team the person belongs to.
 */
export function useActiveTeam(me: Me | undefined, fromUrl: string | null) {
  const [stored, setStored] = useState<string | null>(null);
  useEffect(() => setStored(localStorage.getItem(TEAM_KEY)), []);

  const teamId = useMemo(() => {
    if (!me) return null;
    const mine = me.teams.map((t) => t.id);
    if (fromUrl && (mine.includes(fromUrl) || me.isOrgLeader || me.isAdmin)) return fromUrl;
    if (stored && mine.includes(stored)) return stored;
    return mine[0] ?? null;
  }, [me, fromUrl, stored]);

  const choose = (id: string) => {
    localStorage.setItem(TEAM_KEY, id);
    setStored(id);
  };
  return { teamId, choose };
}

export function teamRole(me: Me | undefined, teamId: string | null) {
  return me?.teams.find((t) => t.id === teamId)?.role ?? null;
}

export function managesTeam(me: Me | undefined, teamId: string | null) {
  const role = teamRole(me, teamId);
  return role === "LEAD" || role === "DEPUTY";
}
