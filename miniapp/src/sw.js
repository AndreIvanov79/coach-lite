// The browser version without a network. Pages come from the network first, so a new version shows from its first opening;
// the other files are taken from the copy of the same version. VERSION and FILES are filled in by vite.config.ts.
const CACHE = "coach-lite-" + VERSION, HOME = new URL("./", self.location).href;
self.addEventListener("install", e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(HOME + f, { cache: "no-cache" })))));
});
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("coach-lite-") && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
const kept = async url => (await caches.open(CACHE)).match(url);
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || !url.href.startsWith(HOME)) return;
  url.search = url.hash = "";
  if (e.request.mode === "navigate") {
    const page = url.href.endsWith("/") ? url.href + "index.html" : url.href;
    e.respondWith((async () => {
      const own = await kept(page), net = fetch(e.request, { cache: "no-cache" });
      if (!own) return net;
      // A gym with one bar of signal: four seconds, then the copy.
      return Promise.race([net.catch(() => own), new Promise(r => setTimeout(() => r(own), 4000))]);
    })());
    return;
  }
  e.respondWith(kept(url.href).then(own => own ?? fetch(e.request)));
});
