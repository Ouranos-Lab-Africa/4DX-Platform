"use client";

import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";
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
