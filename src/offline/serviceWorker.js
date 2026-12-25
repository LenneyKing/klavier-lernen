// Hält alle Dateien der App auf dem Gerät bereit. Die beiden Platzhalter füllt der Build aus.
const CACHE = "klavier-lernen-__VERSION__";
const FILES = __FILES__;

self.addEventListener("install", (event) => {
  // „reload“ holt die Dateien frisch vom Server statt aus dem Zwischenspeicher des Browsers.
  const requests = FILES.map((file) => new Request(file, { cache: "reload" }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(requests)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(removeOldVersions().then(() => self.clients.claim()));
});

self.addEventListener("message", (event) => {
  if (event.data === "activate") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method === "GET" && request.url.startsWith(self.registration.scope)) event.respondWith(answer(request));
});

async function answer(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request.mode === "navigate" ? "./" : request, { ignoreSearch: true });
  return saved ?? fetch(request);
}

async function removeOldVersions() {
  // Andere Projekte desselben GitHub-Kontos teilen sich den Speicher. Deren Dateien bleiben unberührt.
  const names = await caches.keys();
  await Promise.all(names.filter((name) => name.startsWith("klavier-lernen-") && name !== CACHE).map((name) => caches.delete(name)));
}
