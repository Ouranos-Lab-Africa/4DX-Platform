"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Glide, Grow } from "../motion";
import { cn, Icon, useEscape } from "../ui";

export type PhoneTab = { href: string; label: string; icon: string; active: boolean; shortcuts: { label: string; icon: string; go: string | (() => void) }[] };

const HOLD_MS = 420;

/** Small while you read down the page, full size as soon as you go back up or reach the end. */
function useSmall(pathname: string) {
  const [small, setSmall] = useState(false);
  useEffect(() => {
    setSmall(false);
    let was = window.scrollY;
    const look = () => {
      const y = Math.max(0, window.scrollY);
      const end = document.documentElement.scrollHeight - window.innerHeight - y < 40;
      if (y < 64 || end) setSmall(false);
      else if (Math.abs(y - was) < 8) return;
      else setSmall(y > was);
      was = y;
    };
    window.addEventListener("scroll", look, { passive: true });
    return () => window.removeEventListener("scroll", look);
  }, [pathname]);
  return small;
}

/** The bar at the bottom of a phone. Hold a tab for its shortcuts; they are all somewhere else too. */
export function PhoneNav({ tabs, onNew, hidden }: { tabs: PhoneTab[]; onNew?: () => void; hidden?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const small = useSmall(pathname);
  const [tapped, setTapped] = useState("");
  const [held, setHeld] = useState<string | null>(null);
  const hold = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const justHeld = useRef(false);
  const menu = useRef<HTMLDivElement>(null);
  const letGo = () => {
    if (hold.current) clearTimeout(hold.current.timer);
    hold.current = null;
  };
  useEffect(() => letGo, []);
  useEffect(() => setHeld(null), [pathname]);
  useEscape(held !== null, () => setHeld(null));
  useEffect(() => {
    if (held === null) return;
    const outside = (e: PointerEvent) => !menu.current?.contains(e.target as Node) && setHeld(null);
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [held]);
  const open = tabs.find((t) => t.href === held);

  return (
    <div className={cn("pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-center gap-2.5 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] transition-[translate,opacity] duration-200 motion-reduce:transition-none md:hidden", hidden && "translate-y-4 opacity-0")} inert={hidden}>
      {open && (
        <div ref={menu} role="menu" aria-label={`${open.label}: shortcuts`} className="pointer-events-auto absolute inset-x-4 bottom-[calc(100%+0.5rem)] rounded-2xl border border-zinc-200 bg-white p-1.5 shadow-xl">
          <Grow />
          {open.shortcuts.map((s) => (
            <button
              key={s.label}
              role="menuitem"
              onClick={() => {
                setHeld(null);
                if (typeof s.go === "string") router.push(s.go);
                else s.go();
              }}
              className="flex h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] text-zinc-800 active:bg-zinc-100"
            >
              <Icon name={s.icon} className="text-[21px] text-zinc-500" />
              {s.label}
            </button>
          ))}
        </div>
      )}
      <nav data-tour="nav" data-small={small || undefined} className={cn("phone-nav pointer-events-auto relative isolate flex rounded-full border border-zinc-200 bg-white p-1 shadow-lg", !small && "flex-1")}>
        <Glide on={`${pathname}${small}`} className="-z-10 rounded-full bg-zinc-100" />
        {tabs.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            prefetch
            aria-label={t.label}
            aria-current={t.active ? "page" : undefined}
            aria-haspopup={t.shortcuts.length ? "menu" : undefined}
            data-on={t.active || undefined}
            draggable={false}
            onPointerDown={(e) => {
              justHeld.current = false;
              if (!t.shortcuts.length || e.pointerType === "mouse") return;
              letGo();
              hold.current = {
                x: e.clientX,
                y: e.clientY,
                timer: setTimeout(() => {
                  justHeld.current = true;
                  navigator.vibrate?.(8);
                  setHeld(t.href);
                }, HOLD_MS),
              };
            }}
            onPointerMove={(e) => hold.current && Math.hypot(e.clientX - hold.current.x, e.clientY - hold.current.y) > 10 && letGo()}
            onPointerUp={letGo}
            onPointerCancel={letGo}
            onContextMenu={(e) => t.shortcuts.length && e.preventDefault()}
            onClick={(e) => {
              if (justHeld.current) return e.preventDefault();
              setTapped(t.href);
            }}
            className={cn("phone-tab flex select-none flex-col items-center justify-center rounded-full text-[11px] font-medium [-webkit-touch-callout:none]", small ? "px-5" : "flex-1", t.active ? "text-zinc-900" : "text-zinc-500")}
          >
            <Icon key={String(t.active)} name={t.icon} filled={t.active} className={cn("text-[23px]", t.active && tapped === t.href && "tab-pop")} />
            <span className="phone-label">{t.label}</span>
          </Link>
        ))}
      </nav>
      {onNew && (
        <button onClick={onNew} aria-label="New task" data-tour="new-task" className={cn("pointer-events-auto flex shrink-0 items-center justify-center rounded-full bg-zinc-900 text-white shadow-lg transition-[width,height] duration-200 active:scale-95 motion-reduce:transition-none", small ? "h-12 w-12" : "h-[58px] w-[58px]")}>
          <Icon name="add" className="text-[28px]" />
        </button>
      )}
    </div>
  );
}
