"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { calm } from "./motion";

export type Theme = "light" | "dark" | "device";
const KEY = "4dx-theme";
const DARK = "(prefers-color-scheme: dark)";

/** Kept on the device, so the sign-in page has it too, and it's there before the page is drawn. */
const saved = (): Theme => {
  try {
    const t = localStorage.getItem(KEY);
    return t === "dark" || t === "device" ? t : "light";
  } catch {
    return "light";
  }
};
const isDark = (t: Theme) => t === "dark" || (t === "device" && matchMedia(DARK).matches);

/** `dark` is what's on screen now, whichever way it was chosen. */
export const useTheme = create<{ theme: Theme; dark: boolean }>(() => ({ theme: "light", dark: false }));

function show(theme: Theme) {
  const dark = isDark(theme);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#111113" : "#ffffff");
  useTheme.setState({ theme, dark });
}

/** The new colours spread out from where it was pressed. */
export function chooseTheme(theme: Theme, from?: { x: number; y: number }) {
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Private windows may refuse. It still changes for now.
  }
  if (isDark(theme) === useTheme.getState().dark || calm() || !document.startViewTransition) return show(theme);
  const { x, y } = from ?? { x: innerWidth / 2, y: innerHeight / 2 };
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.documentElement.dataset.spreading = "";
  const change = document.startViewTransition(() => show(theme));
  change.ready
    .then(() => document.documentElement.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] }, { duration: 420, easing: "cubic-bezier(.4,0,.2,1)", pseudoElement: "::view-transition-new(root)" }))
    .catch(() => {});
  change.finished.finally(() => delete document.documentElement.dataset.spreading);
}

/** Follows the device, and other 4DX tabs. */
export function useThemeKeeper() {
  useEffect(() => {
    const again = () => show(saved());
    again();
    const device = matchMedia(DARK);
    const other = (e: StorageEvent) => e.key === KEY && again();
    device.addEventListener("change", again);
    window.addEventListener("storage", other);
    return () => {
      device.removeEventListener("change", again);
      window.removeEventListener("storage", other);
    };
  }, []);
}
