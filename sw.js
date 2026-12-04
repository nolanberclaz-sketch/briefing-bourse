// Service worker de Briefing Bourse.
// - L'app (HTML, CSS, JS, icônes) est servie depuis un cache versionné : démarrage instantané, marche hors ligne.
//   À CHAQUE modification de l'app, change VERSION ci-dessous : les téléphones téléchargent la nouvelle
//   version en arrière-plan et l'app se recharge toute seule.
// - Les données (briefings, cours) passent par le réseau d'abord ; sans réseau (ou après 4 s), la dernière copie.
const VERSION = "bb-v11";
const SHELL = ["./", "index.html", "style.css", "app.js", "icon.svg", "icon-180.png", "icon-192.png", "manifest.webmanifest"];
const DATA = "bb-data";

self.addEventListener("install", e => {
  // chaque fichier séparément : un fichier manquant ne doit pas bloquer l'installation
  e.waitUntil(caches.open(VERSION).then(c => Promise.all(SHELL.map(u => c.add(new Request(u, {cache: "reload"})).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION && k !== DATA).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const timeout = (ms) => new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms));

self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  const isData = /\/(data|config)\/[^/]+\.json$/.test(url.pathname) || /\/data\/briefings\//.test(url.pathname);
  if (isData) {
    e.respondWith((async () => {
      const cache = await caches.open(DATA);
      try {
        const res = await Promise.race([fetch(req, {cache: "no-cache"}), timeout(4000)]);
        if (res.ok) cache.put(url.pathname, res.clone());
        return res;
      } catch {
        const hit = await cache.match(url.pathname);
        if (hit) { const h = new Headers(hit.headers); h.set("X-From-Cache", "1"); return new Response(hit.body, {status: 200, headers: h}); }
        return new Response("hors ligne", {status: 503});
      }
    })());
    return;
  }
  // coquille de l'app : cache d'abord, réseau en secours
  e.respondWith(caches.match(req, {ignoreSearch: true}).then(hit => hit || fetch(req).then(res => {
    if (res.ok && url.pathname.endsWith("/")) caches.open(VERSION).then(c => c.put(req, res.clone()));
    return res;
  }).catch(() => caches.match("index.html"))));
});
