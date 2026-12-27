"use client";

import { useId, useEffect, useRef, useState, type ReactNode } from "react";
import { useSwipeAway } from "./swipe";
import { create } from "zustand";
import { initials, type Tone } from "./format";
import { Glide, Grow, Skeleton, useBusyBar, useHold, useLean, useThrow } from "./motion";
import { useSync } from "./offline/sync";
import type { Health } from "./types";

export function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

export function Icon({ name, className, filled }: { name: string; className?: string; filled?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn("material-symbols-outlined select-none leading-none", className)}
      style={filled ? { fontVariationSettings: "'FILL' 1, 'wght' 400, 'GRAD' 0, 'opsz' 24" } : undefined}
    >
      {name}
    </span>
  );
}

// ─── Buttons ────────────────────────────────────────────────────────────────

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "success";
  size?: "sm" | "md";
  icon?: string;
  loading?: boolean;
  /** Leans toward the mouse. On for the main buttons, unless told otherwise. */
  lean?: boolean;
  /** What is still missing. The button looks off, and says this when it's pressed. */
  why?: string | false | null;
};

export function Button({ variant = "secondary", size = "md", icon, loading, lean = variant === "primary" && size === "md", why, onClick, className, children, disabled, ...rest }: ButtonProps) {
  const bar = useBusyBar(loading);
  const leaning = useLean<HTMLButtonElement>(lean && !why);
  const [pressed, setPressed] = useState(false);
  const id = useId();
  const telling = Boolean(why && pressed);
  const variants = {
    primary: why ? "bg-zinc-400 text-white" : "bg-zinc-900 text-white hover:bg-zinc-700 disabled:bg-zinc-400",
    secondary: "bg-white text-zinc-800 border border-zinc-300 hover:bg-zinc-50 disabled:text-zinc-400",
    ghost: "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 disabled:text-zinc-300",
    danger: "bg-white text-red-700 border border-red-200 hover:bg-red-50",
    success: "bg-emerald-700 text-snow hover:bg-emerald-600",
  };
  const sizes = { sm: "h-8 px-3 text-[13px] gap-1.5", md: "h-10 px-4 text-sm gap-2" };
  const button = (
    <button
      {...rest}
      {...leaning}
      onClick={(e) => {
        if (!why) return onClick?.(e);
        e.preventDefault(); // nor does it send the form it's in
        setPressed(true);
      }}
      aria-disabled={why ? true : undefined}
      aria-describedby={telling ? id : undefined}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      data-bar={bar ?? undefined}
      className={cn(
        "btn inline-flex shrink-0 items-center justify-center rounded-lg font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 disabled:cursor-not-allowed",
        variants[variant],
        sizes[size],
        className,
      )}
    >
      {icon && <Icon name={icon} className={size === "sm" ? "text-[17px]" : "text-[19px]"} />}
      {lean ? <span className="lean-label">{children}</span> : children}
    </button>
  );
  if (!telling) return button;
  // In a row of buttons this takes a line of its own, above them.
  return (
    <>
      <p id={id} role="alert" className="order-first flex basis-full items-center justify-end gap-1.5 text-[13px] text-amber-800">
        <Icon name="info" className="text-[16px]" />
        {why}
      </p>
      {button}
    </>
  );
}

/** The same movements for a button with a look of its own, like the ones on the sign-in pages. */
export function PlainButton({ loading, className, children, disabled, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean }) {
  const bar = useBusyBar(loading);
  const leaning = useLean<HTMLButtonElement>(true);
  return (
    <button {...rest} {...leaning} disabled={disabled || loading} aria-busy={loading || undefined} data-bar={bar ?? undefined} className={cn("btn", className)}>
      <span className="lean-label inline-block">{children}</span>
    </button>
  );
}

export function IconButton({ icon, label, className, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon: string; label: string }) {
  return (
    <button
      {...rest}
      aria-label={label}
      title={label}
      className={cn("inline-flex h-9 w-9 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900", className)}
    >
      <Icon name={icon} className="text-[20px]" />
    </button>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span role="status" aria-label="Loading" className={cn("inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent opacity-70", className)} />;
}

// ─── Surfaces ───────────────────────────────────────────────────────────────

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cn("rounded-xl border border-zinc-200 bg-white", className)}>
      {children}
    </div>
  );
}

/** A number that needs attention: solid colour, so it's the first thing you see. */
export function CountPill({ tone, children, className }: { tone: "red" | "amber"; children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums", tone === "red" ? "bg-red-600 text-snow" : "bg-amber-400 text-amber-950", className)}>{children}</span>;
}

export function SectionTitle({ children, count, urgent, action, hint }: { children: ReactNode; count?: number; /** The count is something to deal with, so it stands out. */ urgent?: boolean; action?: ReactNode; hint?: ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <div>
        <h2 className="text-[15px] font-semibold text-zinc-900">
          {children}
          {count !== undefined && (urgent ? <CountPill tone="amber" className="ml-2">{count}</CountPill> : <span className="ml-2 font-normal text-zinc-400">{count}</span>)}
        </h2>
        {hint && <p className="mt-0.5 text-[13px] text-zinc-500">{hint}</p>}
      </div>
      {action}
    </div>
  );
}

/** The page's title, once it has scrolled up out of sight. The bar at the top of a phone shows it then. */
export const useTuckedTitle = create<{ title: string | null }>(() => ({ title: null }));

export function PageHeader({ title, subtitle, actions, tour, actionsTour }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; tour?: string; actionsTour?: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const words = typeof title === "string" ? title : null;
  useEffect(() => {
    const el = heading.current;
    if (!el || !words) return;
    const watch = new IntersectionObserver(([seen]) => useTuckedTitle.setState({ title: seen.isIntersecting || seen.boundingClientRect.top > 60 ? null : words }), { rootMargin: "-56px 0px 0px 0px" });
    watch.observe(el);
    return () => {
      watch.disconnect();
      useTuckedTitle.setState({ title: null });
    };
  }, [words]);
  return (
    <div data-tour={tour} className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 ref={heading} className="text-2xl font-semibold tracking-tight text-zinc-900">{title}</h1>
        {subtitle && <div className="mt-1 text-sm text-zinc-500">{subtitle}</div>}
      </div>
      {actions && <div data-tour={actionsTour} className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const TONES: Record<Tone, string> = {
  neutral: "bg-zinc-100 text-zinc-700",
  green: "bg-emerald-100 text-emerald-800",
  amber: "bg-amber-100 text-amber-900",
  red: "bg-red-100 text-red-800",
  blue: "bg-sky-100 text-sky-800",
  dark: "bg-zinc-900 text-white",
};

export function Badge({ tone = "neutral", icon, children, className }: { tone?: Tone; icon?: string; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-medium", TONES[tone], className)}>
      {icon && <Icon name={icon} className="text-[14px]" />}
      {children}
    </span>
  );
}

const HEALTH_DOT: Record<Health, string> = {
  green: "bg-emerald-500",
  amber: "bg-amber-500",
  red: "bg-red-500",
  neutral: "bg-zinc-300",
};

export function HealthDot({ health, className }: { health: Health; className?: string }) {
  return <span className={cn("inline-block h-2.5 w-2.5 shrink-0 rounded-full", HEALTH_DOT[health], className)} />;
}

const BAR: Record<Health, string> = {
  green: "bg-emerald-500",
  amber: "bg-amber-500",
  red: "bg-red-500",
  neutral: "bg-zinc-800",
};

/** value and marker are 0..1. The marker shows where we should be by now. The empty part is tinted too, so a target nobody has started still shows as behind. */
const TRACK: Record<Health, string> = { green: "bg-emerald-100", amber: "bg-amber-100", red: "bg-red-200", neutral: "bg-zinc-100" };

export function Progress({ value, health = "neutral", marker, className, thin }: { value: number; health?: Health; marker?: number; className?: string; thin?: boolean }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className={cn("relative w-full rounded-full", TRACK[health], thin ? "h-1.5" : "h-2.5", className)}>
      <div className={cn("h-full rounded-full transition-[width] duration-500", BAR[health])} style={{ width: `${pct}%` }} />
      {marker !== undefined && marker > 0 && marker < 1 && (
        <div className="absolute -top-1 -bottom-1 w-0.5 rounded bg-shade/60" style={{ left: `${marker * 100}%` }} title="Where we should be by now" />
      )}
    </div>
  );
}

const AVATAR_COLORS = ["bg-sky-100 text-sky-800", "bg-emerald-100 text-emerald-800", "bg-amber-100 text-amber-800", "bg-rose-100 text-rose-800", "bg-violet-100 text-violet-800", "bg-teal-100 text-teal-800"];

export function Avatar({ name, size = "md" }: { name: string; size?: "sm" | "md" | "lg" }) {
  const color = AVATAR_COLORS[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_COLORS.length];
  const sizes = { sm: "h-6 w-6 text-[10px]", md: "h-8 w-8 text-xs", lg: "h-10 w-10 text-sm" };
  return (
    <span title={name} className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-semibold", color, sizes[size])}>
      {initials(name)}
    </span>
  );
}

export function EmptyState({ icon, title, body, action, compact }: { icon: string; title: string; body?: ReactNode; action?: ReactNode; compact?: boolean }) {
  return (
    <div className={cn("flex flex-col items-center text-center", compact ? "py-6" : "py-12")}>
      <Icon name={icon} className="mb-2 text-[32px] text-zinc-300" />
      <p className="text-sm font-medium text-zinc-800">{title}</p>
      {body && <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-zinc-500">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** `rows` is for a list inside something, `page` for a whole page, `app` before there's a page at all. */
export function PageLoading({ kind = "page" }: { kind?: "page" | "rows" | "app" }) {
  const online = useSync((s) => s.online);
  if (!online) return <EmptyState icon="cloud_off" title="Not on this device yet" body="Open this page once with internet. After that it works offline too." />;
  if (kind !== "app") return <Skeleton kind={kind} />;
  return (
    <div className="flex min-h-[40vh] items-center justify-center text-zinc-400">
      <Spinner className="h-6 w-6" />
    </div>
  );
}

export function ErrorNote({ error }: { error: { message: string } | null | undefined }) {
  if (!error) return null;
  return (
    <div className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-800">
      <Icon name="error" className="mt-px text-[16px]" />
      <span>{error.message}</span>
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options, className, tour, title }: { tour?: string; title?: string; value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode; count?: number; urgent?: boolean }[]; className?: string }) {
  return (
    <div data-tour={tour} title={title} className={cn("relative isolate inline-flex max-w-full overflow-x-auto rounded-lg bg-zinc-100 p-0.5", className)}>
      <Glide on={value} className="-z-10 rounded-md bg-raised shadow-sm ring-1 ring-zinc-300" />
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          data-on={value === o.value || undefined}
          className={cn(
            "whitespace-nowrap rounded-md px-3 py-1.5 text-[13px] transition-colors",
            // The bold copy keeps its room when it isn't chosen, so nothing shifts.
            value === o.value ? "font-semibold text-zinc-900" : "font-medium text-zinc-500 hover:text-zinc-800",
          )}
        >
          {o.label}
          {o.count !== undefined && o.count > 0 && (o.urgent ? <CountPill tone="red" className="ml-1.5">{o.count}</CountPill> : <span className="ml-1.5 text-zinc-400">{o.count}</span>)}
        </button>
      ))}
    </div>
  );
}

// ─── Forms ──────────────────────────────────────────────────────────────────

export function Field({ label, hint, children, className, tour }: { label: string; hint?: ReactNode; children: ReactNode; className?: string; tour?: string }) {
  return (
    <label className={cn("block", className)} data-tour={tour}>
      <span className="mb-1.5 block text-[13px] font-medium text-zinc-800">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-zinc-500">{hint}</span>}
    </label>
  );
}

/** Full width unless the caller sets its own width (cn does not resolve conflicts). */
const width = (className?: string) => (className && /(^|\s)w-/.test(className) ? "" : "w-full");

const inputCls =
  "rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900 disabled:bg-zinc-50";

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(inputCls, width(props.className), "h-10", props.className)} />;
}

export function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={3} {...props} className={cn(inputCls, width(props.className), "py-2 leading-relaxed", props.className)} />;
}

export function Select({ children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props} className={cn(inputCls, width(props.className), "h-10 pr-8", props.className)}>
      {children}
    </select>
  );
}

/** On or off. A real checkbox underneath, so labels, keys and screen readers just work. */
export function Switch({ className, ...props }: Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">) {
  return <input {...props} type="checkbox" role="switch" className={cn("switch", className)} />;
}

// ─── Overlays ───────────────────────────────────────────────────────────────

/** What is open right now, the one on top last. Escape closes only that one. */
const layers: object[] = [];

export function useEscape(open: boolean, onClose: () => void) {
  const ref = useRef(onClose);
  useEffect(() => {
    ref.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    const layer = {};
    layers.push(layer);
    const handler = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && layers.at(-1) === layer && ref.current();
    window.addEventListener("keydown", handler);
    return () => {
      window.removeEventListener("keydown", handler);
      layers.splice(layers.indexOf(layer), 1);
    };
  }, [open]);
}

/** The page behind stays put, and typing goes to what just opened. */
function useOpened(open: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    if (!ref.current?.contains(before)) ref.current?.focus({ preventScroll: true });
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, [open]);
  return ref;
}

type Question = { title: string; body?: string; yes?: string; no?: string; danger?: boolean; /** Can't be undone: the button has to be held down. */ hold?: boolean };
const useQuestion = create<{ asking: (Question & { answer: (yes: boolean) => void }) | null }>(() => ({ asking: null }));

/** Asks before something that matters: `if (await ask({ title: "Delete this task?" })) …` */
export function ask(question: Question): Promise<boolean> {
  return new Promise((resolve) => {
    useQuestion.getState().asking?.answer(false);
    useQuestion.setState({
      asking: {
        ...question,
        answer: (yes) => {
          useQuestion.setState({ asking: null });
          resolve(yes);
        },
      },
    });
  });
}

export const askToLeave = () => ask({ title: "Leave without saving?", body: "What you typed will be lost.", yes: "Leave", no: "Keep editing", danger: true });

/** Shows whatever `ask` is asking. Once per app. */
export function Asker() {
  const asking = useQuestion((s) => s.asking);
  const no = () => asking?.answer(false);
  useEscape(Boolean(asking), no);
  const box = useOpened(Boolean(asking));
  if (!asking) return null;
  return (
    <div className="fixed inset-0 z-[65] flex items-center justify-center bg-shade/40 p-5" onMouseDown={(e) => e.target === e.currentTarget && no()}>
      <div ref={box} tabIndex={-1} role="alertdialog" aria-modal aria-label={asking.title} className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl outline-none">
        <Grow name="ask" />
        <h2 className="text-base font-semibold text-zinc-900">{asking.title}</h2>
        {asking.body && <p className="mt-1.5 text-sm text-zinc-600">{asking.body}</p>}
        {asking.hold && <p className="mt-2 text-[13px] text-zinc-500">Hold the red button until it fills up.</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button autoFocus={asking.danger} onClick={no}>{asking.no ?? "Cancel"}</Button>
          {asking.hold ? (
            <HoldButton label={asking.yes ?? "Yes"} onHeld={() => asking.answer(true)} />
          ) : (
          <Button autoFocus={!asking.danger} variant="primary" className={asking.danger ? "bg-red-700! text-snow! hover:bg-red-800!" : undefined} onClick={() => asking.answer(true)}>
            {asking.yes ?? "Yes"}
          </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/** For what can't be undone. Let go early and nothing happens. */
function HoldButton({ label, onHeld }: { label: string; onHeld: () => void }) {
  const { held, fill, props } = useHold(onHeld);
  return (
    <button {...props} className={cn("btn relative isolate inline-flex h-10 touch-none select-none items-center overflow-hidden rounded-lg border border-red-700 bg-red-50 px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900", held ? "text-red-950" : "text-red-800")}>
      <span aria-hidden className="absolute inset-0 -z-10 origin-left bg-red-300" style={fill} />
      Hold to {label.charAt(0).toLowerCase() + label.slice(1)}
    </button>
  );
}

export function Modal({ open, onClose, title, children, footer, wide, help, savesAsYouGo }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean; help?: ReactNode; /** Nothing to lose by closing it. */ savesAsYouGo?: boolean }) {
  // Closing by accident (Escape, a click outside, the cross) shouldn't throw away what was typed.
  const typed = useRef(false);
  useEffect(() => {
    typed.current = false;
  }, [open]);
  const leave = async () => {
    if (savesAsYouGo || !typed.current || (await askToLeave())) onClose();
  };
  useEscape(open, leave);
  const box = useOpened(open);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-shade/40 sm:items-center sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && leave()}>
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal
        aria-label={typeof title === "string" ? title : undefined}
        // Not passed on: a dialog inside this one looks after itself.
        onInput={(e) => {
          typed.current = true;
          e.stopPropagation();
        }}
        className={cn("flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white shadow-xl outline-none sm:rounded-2xl", wide ? "sm:max-w-2xl" : "sm:max-w-lg")}
      >
        <Grow />
        <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-4">
          <h2 className="text-base font-semibold text-zinc-900">{title}</h2>
          <div className="flex items-center gap-1">
            {help}
            <IconButton icon="close" label="Close" onClick={leave} />
          </div>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-zinc-100 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Drawer({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  useEscape(open, onClose);
  const box = useOpened(open);
  useSwipeAway(box, open, onClose);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-shade/30" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside ref={box} tabIndex={-1} aria-label="Task" className="flex h-full w-full max-w-xl touch-pan-y flex-col bg-white shadow-2xl outline-none">
        <Grow slide />
        {children}
      </aside>
    </div>
  );
}

/** Small anchored menu. */
export function Menu({ trigger, children, align = "right", up = false }: { trigger: (toggle: () => void) => ReactNode; children: (close: () => void) => ReactNode; align?: "left" | "right"; up?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);
  return (
    <div ref={ref} className="relative">
      {trigger(() => setOpen((o) => !o))}
      {open && (
        <div className={cn("absolute z-30 min-w-48 rounded-xl border border-zinc-200 bg-white py-1 shadow-lg", up ? "bottom-full mb-1" : "mt-1", align === "right" ? "right-0" : "left-0")}>
          <Grow trigger={ref} />
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function MenuItem({ icon, children, onClick, danger }: { icon?: string; children: ReactNode; onClick: (e: React.MouseEvent) => void; danger?: boolean }) {
  return (
    <button onClick={onClick} className={cn("flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-zinc-50", danger ? "menu-danger text-red-700" : "text-zinc-700")}>
      {icon && <Icon name={icon} className="text-[18px] text-zinc-400" />}
      {children}
    </button>
  );
}

// ─── Toasts ─────────────────────────────────────────────────────────────────

type ToastAction = { label: string; run: () => void };
type Toast = { id: number; text: string; tone: "ok" | "error"; action?: ToastAction };
const useToasts = create<{ toasts: Toast[]; push: (t: Omit<Toast, "id">) => void; drop: (id: number) => void }>((set) => ({
  toasts: [],
  push: (t) => {
    const id = Date.now() + Math.random();
    // Saying the same thing again replaces it, rather than piling up.
    set((s) => ({ toasts: [...s.toasts.filter((x) => x.text !== t.text), { ...t, id }].slice(-3) }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })), t.action ? 9000 : t.tone === "error" ? 6000 : 3500);
  },
  drop: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
}));

export function toast(text: string, tone: "ok" | "error" = "ok", action?: ToastAction) {
  useToasts.getState().push({ text, tone, action });
}

export function Toaster() {
  const { toasts, drop } = useToasts();
  return (
    <div className="pointer-events-none fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom))] left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-2 md:bottom-6">
      {toasts.map((t) => (
        <ToastCard key={t.id} toast={t} gone={() => drop(t.id)} />
      ))}
    </div>
  );
}

function ToastCard({ toast: t, gone }: { toast: Toast; gone: () => void }) {
  const { ref, ...thrown } = useThrow(gone);
  return (
    <div className="rise-in">
      <div
        ref={ref}
        {...thrown}
        role={t.tone === "error" ? "alert" : "status"}
        aria-label={t.text}
        className={cn("pointer-events-auto flex max-w-[calc(100vw-2rem)] cursor-pointer select-none items-center gap-2 rounded-lg px-4 py-2.5 text-sm shadow-lg", t.tone === "ok" ? "bg-zinc-900 text-white" : "bg-red-700 text-snow")}
      >
        <Icon name={t.tone === "ok" ? "check" : "error"} className="text-[18px]" />
        {t.text}
        {t.action && (
          <button className="-my-1 ml-2 rounded-md px-2 py-1 font-semibold underline underline-offset-2 hover:bg-white/10" onClick={t.action.run}>
            {t.action.label}
          </button>
        )}
      </div>
    </div>
  );
}
