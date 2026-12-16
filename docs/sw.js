// @ts-nocheck – Service-Worker-Typen (ExtendableEvent, FetchEvent) fehlen in der DOM-Bibliothek der Typprüfung
// Mobility Pulse – Service Worker der Startseite (AG-4): hält die Seite und den zuletzt geladenen Datenstand, damit sie ohne Netz (U-Bahn,
// Funkloch, Flugmodus) mit dem letzten Stand öffnet. Angemeldet von web/app-net.js mit ?d=<Adresse des Datenstands>.
//  - Seite (index.html): erst Netz (neue Fassung), nach 6 s ohne Antwort oder ohne Netz die gespeicherte.
//  - Teile, Wörterbuch, Schriften, Leaflet, Symbole: aus dem Speicher, sonst Netz (Teile tragen einen Inhalts-Hash, der Rest den Build im Namen
//    des Speichers mp-app-<Build>; eine neue Fassung legt einen neuen Speicher an und löscht die alten).
//  - Datenstand (?d=…): erst Netz, nach 8 s oder ohne Netz die zuletzt gespeicherte Datei mit Kopfzeile x-mp-stored (die Seite zeigt dann
//    „Angezeigt wird der Stand von …“). Höchstens 120 Dateien, die ältesten fallen heraus; Dateien über 12 MB werden nicht gehalten.
//  - Alles andere (Live-Abruf der Anbieter, Kartenkacheln, Wetter, Routen, Fahrermodus mit eigenem Service Worker) geht unverändert ins Netz.
const V = 'mp-app-mxpojvt5', DATA = 'mp-data', MAX_DATA = 120, MAX_BYTES = 12e6;
const CORE = ["./", "app.js?v=mxpojvt5", "js/chunk-2TKWHLIL.js", "js/chunk-5NPDLE7O.js", "js/chunk-IWVHD24F.js", "js/chunk-CGEEWGBK.js", "js/chunk-IHSZFQIG.js", "js/chunk-BNVILYK4.js", "js/chunk-7WROOA3X.js", "js/chunk-NSGLJFUS.js", "js/chunk-CQGLCQTD.js", "js/chunk-TKBCNCLX.js", "js/chunk-EYSFIKC2.js", "js/chunk-24BDFLI6.js", "js/chunk-GLY3FRYE.js", "js/chunk-7LR5FVEY.js", "js/chunk-UAF7U6XH.js", "js/chunk-QYKSJZPD.js", "js/chunk-TXECGKRF.js", "js/chunk-GFHBBVR3.js", "js/chunk-YEZ3XR7X.js", "js/chunk-P67AACXI.js", "i18n/de/core.json?v=mxpojvt5", "icons/favicon.ico", "icons/icon.svg", "icons/icon-180.png", "manifest.webmanifest", "vendor/fonts/ibm-plex-sans-latin-400-normal.woff2", "vendor/fonts.css", "vendor/leaflet/leaflet.css", "vendor/leaflet/leaflet.js", "vendor/fonts/ibm-plex-sans-latin-500-normal.woff2", "vendor/fonts/ibm-plex-sans-latin-600-normal.woff2", "vendor/fonts/ibm-plex-sans-latin-700-normal.woff2", "vendor/fonts/ibm-plex-mono-latin-400-normal.woff2", "vendor/fonts/ibm-plex-mono-latin-500-normal.woff2"];
const DATA_BASE = new URL(self.location.href).searchParams.get('d') || '';
const ROOT = new URL('./', self.location.href);
const PAGE = ROOT.href;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(V).then(c => Promise.all(CORE.map(u => c.add(new URL(u, ROOT).href).catch(() => { /* einzelne Datei fehlt: wird beim Laden geholt */ })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('mp-app-') && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

/** Netz oder nach ms die Ersatzantwort (falls vorhanden); ohne Netz sofort die Ersatzantwort */
function race(net, ms, fallback) {
  return new Promise((resolve, reject) => {
    let done = false;
    const tm = setTimeout(async () => { const f = await fallback(); if (f && !done) { done = true; resolve(f); } }, ms);
    net.then((r) => { clearTimeout(tm); if (!done) { done = true; resolve(r); } },
      async (err) => { clearTimeout(tm); if (done) return; const f = await fallback(); done = true; if (f) resolve(f); else reject(err); });
  });
}

async function page(req) {
  const c = await caches.open(V);
  const net = fetch(req).then((r) => { if (r.ok && r.type === 'basic') c.put(PAGE, r.clone()); return r; });
  return race(net, 6000, () => c.match(PAGE));
}

async function asset(req) {
  const c = await caches.open(V), hit = await c.match(req);
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok && r.type === 'basic') c.put(req, r.clone());
  return r;
}

async function trim(c) {
  const ks = await c.keys();
  for (let i = 0; i < ks.length - MAX_DATA; i++) await c.delete(ks[i]); // älteste zuerst (Reihenfolge des Ablegens)
}

/** Datenstand: Schlüssel ohne Anhang (?t=…), damit je Datei nur die letzte Fassung liegt */
function data(req) {
  const key = req.url.split('?')[0];
  const net = fetch(req);
  const done = net.then(async (r) => {
    const len = +(r.headers.get('content-length') || 0);
    if (!r.ok || (r.type !== 'basic' && r.type !== 'cors') || len > MAX_BYTES) return;
    const c = await caches.open(DATA); await c.delete(key); await c.put(key, r.clone()); await trim(c);
  }).catch(() => { /* ohne Netz: nichts zu speichern */ });
  const stored = async () => {
    const hit = await (await caches.open(DATA)).match(key); if (!hit) return null;
    const h = new Headers(hit.headers); h.set('x-mp-stored', hit.headers.get('date') || '1');
    return new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers: h });
  };
  return { res: race(net.then(r => r.clone()), 8000, stored), done };
}

self.addEventListener('fetch', (e) => {
  const req = e.request; if (req.method !== 'GET') return;
  if (DATA_BASE && req.url.startsWith(DATA_BASE)) { const d = data(req); e.respondWith(d.res); e.waitUntil(d.done); return; }
  const u = new URL(req.url); if (u.origin !== ROOT.origin || !u.pathname.startsWith(ROOT.pathname)) return;
  const rel = u.pathname.slice(ROOT.pathname.length);
  if (req.mode === 'navigate') { if (rel === '' || rel === 'index.html') e.respondWith(page(req)); return; }
  if (/^(js\/|vendor\/|icons\/|i18n\/|app\.js$|manifest\.webmanifest$)/.test(rel)) e.respondWith(asset(req));
});
