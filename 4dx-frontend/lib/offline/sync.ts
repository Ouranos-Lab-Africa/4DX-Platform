/**
 * Working without internet.
 *
 * Reading: everything the person has seen is kept on the device and shown again.
 * Writing: changes to tasks go into an outbox, and show on screen as if saved.
 * When the server can be reached again the outbox is sent first, in order, and
 * only then is anything fetched, so an old answer can't overwrite new work.
 * The server carries out each change once, however often it's sent (server/deviceChanges.ts).
 */
import { createTRPCUntypedClient, httpLink } from "@trpc/client";
import { dehydrate, hydrate, onlineManager, type DehydratedState, type QueryClient } from "@tanstack/react-query";
import superjson from "superjson";
import { create } from "zustand";
import { toast } from "../ui";
import { kv, outbox } from "./db";

export type Change = {
  id: string;
  /** Order made in. */
  at: number;
  userId: string;
  path: string;
  input: unknown;
  /** What to call it if it can't be saved: "Mark “Call Dangote” as done". */
  label: string;
  taskId?: string;
  tries?: number;
  /** Why the server refused it. It then waits for the person to decide. */
  refused?: string;
};

type SyncState = { ready: boolean; online: boolean; sending: boolean; waiting: Change[]; refused: Change[] };
export const useSync = create<SyncState>(() => ({ ready: false, online: true, sending: false, waiting: [], refused: [] }));

export const ALREADY_SAVED = "ALREADY_SAVED";
const BUILD = process.env.NEXT_PUBLIC_BUILD ?? "dev";
const PROBE_MS = 8000;
const SAVE_MS = 1500;
const GIVE_UP_AFTER = 6;

let client: QueryClient;
let userId: string | null = null;
export const currentUser = () => userId;

// ─── Is the server there? ───────────────────────────────────────────────────

let probing: ReturnType<typeof setInterval> | undefined;

export function goOffline() {
  onlineManager.setOnline(false);
  if (useSync.getState().online) useSync.setState({ online: false });
  probing ??= setInterval(probe, PROBE_MS);
}

async function probe() {
  if (!navigator.onLine) return;
  try {
    const res = await fetch("/api/auth/csrf", { cache: "no-store" });
    if (res.status < 500 && from4dx(res)) await comeBack();
  } catch {
    // Still away.
  }
}

async function comeBack() {
  do {
    if (!(await send())) return;
  } while (useSync.getState().waiting.length > 0);
  clearInterval(probing);
  probing = undefined;
  useSync.setState({ online: true });
  onlineManager.setOnline(true);
  void client.invalidateQueries();
}

/** While the free server wakes up, its host answers with a page of its own. */
const from4dx = (res: Response) => process.env.NODE_ENV !== "production" || res.headers.has("X-4DX");

const BLIP_MS = 700;
/** Moving between networks breaks one request and the next one works. That isn't being offline, so it's tried once more, if that's safe. */
async function steady(input: RequestInfo | URL, init: RequestInit) {
  try {
    return await fetch(input, init);
  } catch (error) {
    const safe = !init.method || init.method === "GET" || new Headers(init.headers).has("x-change-id");
    if (!safe || !navigator.onLine || init.signal?.aborted) throw error;
    await new Promise((resolve) => setTimeout(resolve, BLIP_MS));
    if (!navigator.onLine) throw error;
    return fetch(input, init);
  }
}

/** Used for every request, so the app notices straight away when the server can't be reached. */
export async function reach(input: RequestInfo | URL, init?: RequestInit) {
  try {
    const res = await steady(input, { ...init, credentials: "include" });
    if ((res.status >= 502 && res.status <= 504) || !from4dx(res)) throw new TypeError("Server can't be reached");
    return res;
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "AbortError")) goOffline();
    throw error;
  }
}

// ─── The outbox ─────────────────────────────────────────────────────────────

const direct = createTRPCUntypedClient({
  links: [httpLink({ url: "/api/trpc", transformer: superjson, fetch: (i, o) => reach(i as RequestInfo, o as RequestInit), headers: ({ op }) => ({ "x-change-id": String(op.context.changeId) }) })],
});

const mine = (all: Change[]) => all.filter((c) => c.userId === userId).sort((a, b) => a.at - b.at);
async function reload() {
  const all = mine(await outbox.all<Change>());
  useSync.setState({ waiting: all.filter((c) => !c.refused), refused: all.filter((c) => c.refused) });
  return all.filter((c) => !c.refused);
}

let lastAt = 0;
export async function hold(change: Omit<Change, "at" | "userId">) {
  if (!userId) throw new Error("You need internet for this.");
  lastAt = Math.max(Date.now(), lastAt + 1);
  const full: Change = { ...change, at: lastAt, userId };
  await outbox.put(full);
  useSync.setState((s) => ({ waiting: [...s.waiting, full] }));
  if (useSync.getState().online) void comeBack();
}

let sending: Promise<boolean> | null = null;
/** Sends what's waiting, oldest first. True when nothing is left to send. */
function send() {
  sending ??= (async () => {
    try {
      // One tab at a time.
      return navigator.locks ? await navigator.locks.request("4dx-sync", sendAll) : await sendAll();
    } finally {
      sending = null;
      useSync.setState({ sending: false });
    }
  })();
  return sending;
}

async function sendAll(): Promise<boolean> {
  let saved = 0;
  for (;;) {
    const [next] = await reload();
    if (!next) break;
    useSync.setState({ sending: true });
    try {
      await direct.mutation(next.path, next.input, { context: { changeId: next.id } });
    } catch (e) {
      const error = e as Error & { data?: { httpStatus?: number; code?: string } };
      if (error.message !== ALREADY_SAVED) {
        const status = error.data?.httpStatus;
        if (!status) return false; // Gone again.
        if (error.data?.code === "UNAUTHORIZED") {
          signedOut(error.message);
          return false;
        }
        const tries = (next.tries ?? 0) + 1;
        const passing = status >= 500 || status === 408 || status === 429;
        if (passing && tries < GIVE_UP_AFTER) {
          await outbox.put({ ...next, tries });
          goOffline(); // Try again with the next probe.
          return false;
        }
        await outbox.put({ ...next, tries, refused: passing ? "The server had a problem with this one." : error.message });
        continue;
      }
    }
    await outbox.del(next.id);
    saved++;
  }
  if (saved > 0) toast(saved === 1 ? "Your change is saved" : `All ${saved} changes are saved`);
  return true;
}

export async function tryAgain(change: Change) {
  await outbox.put({ ...change, refused: undefined, tries: 0 });
  await reload();
  await comeBack();
}
export async function discard(change: Change) {
  await outbox.del(change.id);
  await reload();
  void client.invalidateQueries();
}

// ─── What's kept on the device ──────────────────────────────────────────────

const cacheKey = (id: string) => `seen:${id}`;
const NOT_KEPT = new Set(["search"]);
type Kept = { build: string; state: unknown };

let saveTimer: ReturnType<typeof setTimeout> | undefined;
function saveSoon() {
  if (saveTimer || !userId) return;
  saveTimer = setTimeout(async () => {
    saveTimer = undefined;
    if (!userId) return;
    const state = dehydrate(client, {
      shouldDehydrateMutation: () => false,
      shouldDehydrateQuery: (q) => q.state.status === "success" && !NOT_KEPT.has((q.queryKey[0] as string[] | undefined)?.at(-1) ?? ""),
    });
    await kv.set(cacheKey(userId), { build: BUILD, state } satisfies Kept);
  }, SAVE_MS);
}

/** Wipes what was read from this device. Unsent changes stay, for when the same person signs in again. */
export async function forget() {
  const id = userId ?? (await kv.get<string>("user"));
  userId = null;
  clearTimeout(saveTimer);
  saveTimer = undefined;
  await kv.del("user");
  if (id) await kv.del(cacheKey(id));
}

let leaving = false;
/** The server no longer knows this person: their session ran out, or they were switched off. */
export function signedOut(message?: string) {
  if (leaving || !location.pathname.startsWith("/dashboard")) return;
  leaving = true;
  const why = message?.includes("switched off") ? "off" : userId ? "expired" : "";
  void forget().finally(() => location.replace(why ? `/login?why=${why}` : "/login"));
}

/** Called once it's known who is signed in. */
export async function setUser(id: string) {
  if (userId === id) return;
  userId = id;
  await kv.set("user", id);
  saveSoon();
  if ((await reload()).length) void comeBack();
}

let started = false;
export async function start(queryClient: QueryClient) {
  if (started) return;
  started = true;
  client = queryClient;
  // We decide when the app counts as online, not the browser alone.
  onlineManager.setEventListener(() => () => {});
  window.addEventListener("offline", goOffline);
  window.addEventListener("online", probe);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && !useSync.getState().online && void probe());

  const last = await kv.get<string>("user");
  if (last) {
    userId = last;
    const kept = await kv.get<Kept>(cacheKey(last));
    if (kept?.build === BUILD) {
      try {
        // Shown at once, but always checked: opening or refreshing the app must bring in what's new.
        for (const q of (kept.state as DehydratedState).queries) q.state.isInvalidated = true;
        hydrate(client, kept.state);
      } catch {
        await kv.del(cacheKey(last));
      }
    }
    // Hold back fetching until what's waiting has been sent.
    if ((await reload()).length) onlineManager.setOnline(false);
  }
  if (!navigator.onLine) goOffline();
  else if (useSync.getState().waiting.length) void comeBack();
  client.getQueryCache().subscribe((e) => e.type === "updated" && saveSoon());
  useSync.setState({ ready: true });
}
