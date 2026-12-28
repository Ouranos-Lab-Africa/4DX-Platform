import { createTRPCReact } from "@trpc/react-query";
import { httpBatchStreamLink, httpLink, splitLink, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import superjson from "superjson";
import type { AppRouter } from "../../server/routers/_app";
import { CAN_WAIT, Kept } from "./offline/changes";
import { ALREADY_SAVED, currentUser, hold, reach, signedOut, useSync } from "./offline/sync";

export const trpc = createTRPCReact<AppRouter>();

const problem = (error: unknown) => (error as { data?: { httpStatus?: number; code?: string } }).data;
const checkSignedIn = (error: unknown) => {
  if (problem(error)?.code === "UNAUTHORIZED") signedOut((error as Error).message);
};

export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: checkSignedIn }),
  mutationCache: new MutationCache({ onError: checkSignedIn }),
  defaultOptions: {
    queries: {
      staleTime: 15 * 1000,
      // Asking again won't bring back something that was deleted or isn't yours to see.
      retry: (count, error) => {
        const status = problem(error)?.httpStatus ?? 0;
        return !(status >= 400 && status < 500) && count < 3;
      },
      refetchInterval: 30 * 1000,
      refetchOnWindowFocus: true,
      // Kept for as long as the app is open, so pages seen before still open without internet.
      gcTime: 7 * 24 * 60 * 60 * 1000,
    },
    // Offline changes are ours to handle (see below), not the library's to hold back.
    mutations: { networkMode: "always" },
  },
});

let heldAt = 0;
/** True just after a change was kept on the device instead of being saved, so the app can say so. */
export const wasHeld = () => Date.now() - heldAt < 1000;

/** Changes that can wait go to the outbox when the server can't be reached. The rest say they need internet. */
const offlineLink: TRPCLink<AppRouter> = () => ({ op, next }) =>
  observable((observer) => {
    if (op.type !== "mutation") return next(op).subscribe(observer);
    const kind = CAN_WAIT[op.path];
    if (!kind || !currentUser()) {
      if (!useSync.getState().online) {
        observer.error(TRPCClientError.from(new Error("You're offline. This needs internet, so try again when you're connected.")));
        return;
      }
      return next(op).subscribe(observer);
    }

    const input = kind.prepare ? kind.prepare(op.input) : op.input;
    const changeId = crypto.randomUUID();
    let shown: { data: unknown } | null = null;
    const keep = async () => {
      const kept = new Kept(queryClient);
      try {
        await hold({ id: changeId, path: op.path, input, label: kind.label(input, kept), taskId: kind.taskId(input) });
      } catch {
        observer.error(TRPCClientError.from(new Error("This device has no room to keep your change. Try again when you're connected.")));
        return;
      }
      heldAt = Date.now();
      observer.next({ result: { type: "data", data: shown ? shown.data : kind.apply(input, kept) } });
      observer.complete();
    };

    const { online, waiting } = useSync.getState();
    // Earlier changes go first, even if we've just come back.
    if (!online || waiting.length > 0) {
      void keep();
      return;
    }
    // On screen straight away, without waiting for the server's answer. "later" is for a change that has its own moment to show.
    if (!op.context.later) {
      try {
        shown = { data: kind.apply(input, new Kept(queryClient)) };
      } catch {
        // Then it shows when the answer comes, as before.
      }
    }
    return next({ ...op, input, context: { ...op.context, changeId } }).subscribe({
      next: (value) => observer.next(value),
      complete: () => observer.complete(),
      error: (error) => {
        // Either it never arrived or the answer got lost. Sending it again is safe: it carries its own id.
        if (!useSync.getState().online || error.message === ALREADY_SAVED) void keep();
        else {
          // It didn't happen after all, so show things as they really are.
          if (shown) void queryClient.invalidateQueries();
          observer.error(error);
        }
      },
    });
  });

/** For a change sent with "later": show it now. */
export function showChange(path: string, input: unknown) {
  CAN_WAIT[path]?.apply(input, new Kept(queryClient));
}

const url = "/api/trpc";
const transformer = superjson;
const send = (input: RequestInfo | URL | string, init?: unknown) => reach(input as RequestInfo, init as RequestInit);

export const trpcClient = trpc.createClient({
  links: [
    offlineLink,
    splitLink({
      condition: (op) => Boolean(op.context.changeId),
      true: httpLink({ url, transformer, fetch: send, headers: ({ op }) => ({ "x-change-id": String(op.context.changeId) }) }),
      // Each answer is shown as soon as it's ready, so a slow one doesn't hold up the rest.
      false: httpBatchStreamLink({ url, transformer, fetch: send, maxURLLength: 6000 }),
    }),
  ],
});
