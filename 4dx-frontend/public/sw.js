/**
 * Lets 4DX open without internet. It keeps the pages, code and fonts on the
 * device. People's data is not kept here: see lib/offline.
 */
const PAGES = "4dx-pages-1";
const FILES = "4dx-files-1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith("4dx-") && ![PAGES, FILES].includes(name)) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

const isFile = (path) => path.startsWith("/_next/static/") || path.startsWith("/icons/") || ["/favicon.ico", "/manifest.webmanifest", "/apple-icon.png"].includes(path);

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (isFile(url.pathname)) event.respondWith(file(request));
  else if (request.mode === "navigate") event.respondWith(page(event, url));
});

async function file(request) {
  const cache = await caches.open(FILES);
  const kept = await cache.match(request, { ignoreSearch: true });
  // These two can change without their address changing.
  const fresh = () =>
    fetch(request).then((res) => {
      if (res.ok) cache.put(request, res.clone());
      return res;
    });
  if (kept && !request.url.includes("/_next/static/")) {
    fresh().catch(() => {});
    return kept;
  }
  return kept ?? fresh();
}

/** While the free server wakes up, its host answers with a page of its own. */
const from4dx = (res) => res.headers.has("X-4DX");

/** Which version of 4DX a page belongs to: the names of the code it loads. */
const version = async (res) => [...(await res.text()).matchAll(/static\/chunks\/[\w.~-]+\.js/g)].map((m) => m[0]).sort().filter((n, i, all) => n !== all[i - 1]).join();

/** For each page opened from the device: has 4DX changed since that copy? */
const opened = new Map();

/**
 * The page kept on the device, at once: it holds nobody's data, so it's as good as the server's.
 * The server is still asked, for next time. The open page asks if 4DX has changed since, and then starts again.
 */
async function page(event, url) {
  const { request } = event;
  const cache = await caches.open(PAGES);
  const kept = await cache.match(url.pathname);
  const old = kept?.clone();
  const live = fetch(request).then((res) => {
    // The server or something in front of it is down.
    if (kept && ((res.status >= 502 && res.status <= 504) || !from4dx(res))) return kept;
    if (res.ok && from4dx(res) && !res.redirected && url.pathname.startsWith("/dashboard")) cache.put(url.pathname, res.clone());
    return res;
  });
  if (!kept) return live.catch(async () => (await cache.match("/dashboard")) ?? new Response(NOT_KEPT, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }));
  const changed = live.then(async (res) => res !== kept && res.ok && !res.redirected && from4dx(res) && (await version(res)) !== (await version(old))).catch(() => false);
  opened.set(event.resultingClientId, changed);
  event.waitUntil(changed);
  return kept;
}

const NOT_KEPT = `<!doctype html><meta name=viewport content="width=device-width"><title>4DX</title>
<body style="font:16px/1.5 system-ui,sans-serif;display:grid;place-content:center;min-height:90vh;text-align:center;padding:24px;color:#18181b">
<h1 style="font-size:20px;margin:0 0 8px">You're offline</h1><p style="margin:0 0 20px;color:#52525b">Connect to the internet and try again.</p>
<p><button onclick="location.reload()" style="font:inherit;font-weight:600;padding:10px 18px;border:0;border-radius:8px;background:#18181b;color:#fff">Try again</button></p>`;

/** The app asks for its pages to be kept, with everything they need to open. */
self.addEventListener("message", (event) => {
  if (event.data?.type === "changed?") {
    const answer = opened.get(event.source.id);
    opened.delete(event.source.id);
    if (answer) event.waitUntil(answer.then((yes) => yes && event.source.postMessage({ type: "changed" })));
    return;
  }
  if (event.data?.type !== "keep") return;
  event.waitUntil(
    keep(event.data.pages).then(
      () => event.ports[0]?.postMessage({ ok: true }),
      () => event.ports[0]?.postMessage({ ok: false }),
    ),
  );
});

async function keep(paths) {
  const [pages, files] = [await caches.open(PAGES), await caches.open(FILES)];
  const wanted = new Set(["/icons/icon-192.png"]);
  for (const path of paths) {
    const res = await fetch(path, { credentials: "same-origin" });
    if (!res.ok || !from4dx(res) || res.redirected) continue;
    await pages.put(path, res.clone());
    for (const [, asset] of (await res.text()).matchAll(/(static\/(?:chunks|css|media)\/[\w.~@()/-]+\.(?:js|css|woff2))/g)) wanted.add(`/_next/${asset}`);
  }
  for (const path of [...wanted]) {
    let res = await files.match(path);
    if (!res) {
      res = await fetch(path);
      if (!res.ok) continue;
      await files.put(path, res.clone());
    }
    if (path.endsWith(".css")) for (const [, font] of (await res.clone().text()).matchAll(/url\(["']?([^)"']+\.woff2)/g)) wanted.add(new URL(font, new URL(path, self.location.origin)).pathname);
  }
  // Fonts found inside the styles.
  for (const path of wanted) if (path.endsWith(".woff2") && !(await files.match(path))) await fetch(path).then((r) => r.ok && files.put(path, r));
  // Pages and code from older versions aren't needed any more. They go together: one doesn't work without the other.
  for (const old of await pages.keys()) if (!paths.includes(new URL(old.url).pathname)) await pages.delete(old);
  for (const old of await files.keys()) {
    const { pathname } = new URL(old.url);
    if (pathname.startsWith("/_next/static/") && !wanted.has(pathname)) await files.delete(old);
  }
}
