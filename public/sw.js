// Kurd Nakhsha service worker (v46, v52): makes the app open and keep working without internet.
// - pages: always fresh from the internet, the last copy is used when there is no internet
// - built files, icons, sounds and voice clips: kept on the phone
// - map tiles (OpenFreeMap): the ones you have seen, plus "save the map for this route", kept on the phone
const STATIC = 'kn-static-v3'; // v67: new name, so a download page wrongly kept as "/" is thrown away
const DATA = 'kn-data-v1';
const TILES = 'kn-tiles-v1';
// v94: the Kurdish voice of the blind mode is kept by the page itself (kuvoice.js); these must survive an update
const KEEP = [STATIC, DATA, TILES, 'kn-kv-model', 'kn-kv-audio'];
const MAX_TILES = 6000;
const MAX_STATIC = 400;
const MAX_PREFETCH = 3000; // v52: was 5,000; OpenFreeMap allows 3,000 per download
const MAX_BYTES = 48 * 1024 * 1024; // and 50 MB per download
const PARALLEL = 4; // and at most 4 at the same time

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(STATIC).then((c) => c.addAll(['/', '/manifest.webmanifest']).catch(() => {})));
});
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (!KEEP.includes(k)) await caches.delete(k);
  await self.clients.claim();
})()));

async function trim(name, max) {
  const c = await caches.open(name);
  const keys = await c.keys();
  for (let i = 0; i < keys.length - max; i++) await c.delete(keys[i]); // oldest first
}
let tileWrites = 0;

// v77: on a weak signal ("connected" but no data) the network can hang for a minute: with a saved copy, wait at most
// 5 s, then answer from the copy (the network answer still updates the copy when it comes). An error answer
// (404/502) also gives the saved copy when there is one.
async function networkFirst(req, cacheName, fallbackKey) {
  const c = await caches.open(cacheName);
  const key = fallbackKey || req;
  const hit = await c.match(key);
  const net = fetch(req).then((res) => { if (res.ok) c.put(key, res.clone()).catch(() => {}); return res; });
  if (!hit) return net;
  net.catch(() => {});
  const timeout = new Promise((r) => setTimeout(() => r(null), 5000));
  try {
    const res = await Promise.race([net, timeout]);
    if (res && res.ok) return res;
    return hit;
  } catch {
    return hit;
  }
}
async function cacheFirst(req, cacheName) {
  const c = await caches.open(cacheName);
  const hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) c.put(req, res.clone());
  return res;
}
async function staleWhileRevalidate(req, cacheName) {
  const c = await caches.open(cacheName);
  const hit = await c.match(req);
  const fresh = fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()).catch(() => {}); return res; });
  if (hit) { fresh.catch(() => {}); return hit; }
  return fresh;
}
async function tile(req) {
  const c = await caches.open(TILES);
  const hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    // v74: a full phone storage used to turn a tile that did come from the internet into an empty square
    try { await c.put(req, res.clone()); } catch { trim(TILES, MAX_TILES / 2).catch(() => {}); }
    if (++tileWrites % 200 === 0) trim(TILES, MAX_TILES).catch(() => {});
  }
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'tiles.openfreemap.org') {
    // v74: the map style and the list of map pieces (/planet) change every week: the phone's copy is used now and a
    // fresh one is fetched for next time (they were kept for ever, so a phone could keep asking for pieces that are gone)
    if (url.pathname.startsWith('/styles/') || url.pathname === '/planet') { e.respondWith(staleWhileRevalidate(req, TILES)); return; }
    e.respondWith(tile(req)); return;
  }
  if (url.origin !== location.origin) return;
  const p = url.pathname;
  if (p.endsWith('.apk')) return; // v74: the app file is not kept in the phone's cache
  // v94: the Kurdish voice's program files: from the copy the page saved when the voice was downloaded (works offline);
  // the model itself is read by the page in pieces, never through here
  if (p.startsWith('/kv/')) { if (!p.endsWith('.onnx')) e.respondWith(caches.open('kn-kv-model').then((c) => c.match(req)).then((hit) => hit || fetch(req))); return; }
  // v67: only the app's own page is kept as "/" (opening download.html used to replace it, so the app opened
  // offline showed the download page); other pages are kept under their own address
  if (req.mode === 'navigate') { e.respondWith(networkFirst(req, STATIC, p === '/' || p === '/index.html' ? '/' : undefined)); return; }
  if (p === '/version.json' || p.startsWith('/api/stt') || p.startsWith('/api/geo') || p.startsWith('/api/resolve') || p.startsWith('/api/overpass')) return; // always live
  if (p === '/api/hazards' || p.endsWith('.json')) { e.respondWith(networkFirst(req, DATA)); return; }
  if (p.startsWith('/api/')) return;
  if (p.startsWith('/voice/')) { e.respondWith(staleWhileRevalidate(req, DATA)); return; }
  // the built files have a new name for every version (sounds and the keep-awake video never change)
  if (p.startsWith('/assets/') || p.startsWith('/sounds/') || p.endsWith('.mp4')) {
    e.respondWith(cacheFirst(req, STATIC).then((r) => { if (Math.random() < 0.02) trim(STATIC, MAX_STATIC); return r; }));
    return;
  }
  // v57: files that keep the same name but can change (rtl-kurdish.js, icons): the phone's copy now, a fresh copy for next time
  if (/\.(png|webmanifest|js)$/.test(p)) {
    e.respondWith(staleWhileRevalidate(req, STATIC).then((r) => { if (Math.random() < 0.02) trim(STATIC, MAX_STATIC); return r; }));
  }
});

// "save the map for this route": the page sends the tile addresses, they are fetched slowly in the background
self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type !== 'prefetch-tiles' || !Array.isArray(d.urls)) return;
  // v52: OpenFreeMap's rules for one offline download: at most 3,000 pieces, 50 MB and 4 at a time
  const urls = d.urls.filter((u) => typeof u === 'string' && u.startsWith('https://tiles.openfreemap.org/')).slice(0, MAX_PREFETCH);
  const src = e.source;
  e.waitUntil((async () => {
    const c = await caches.open(TILES);
    let done = 0, failed = 0, bytes = 0, full = false;
    for (let i = 0; i < urls.length && !full; i += PARALLEL) {
      await Promise.all(urls.slice(i, i + PARALLEL).map(async (u) => {
        try {
          if (!(await c.match(u))) {
            const r = await fetch(u);
            if (r.ok) { bytes += (await r.clone().blob()).size; await c.put(u, r); } else failed++;
          }
        } catch { failed++; }
        done++;
      }));
      if (bytes >= MAX_BYTES) full = true; // stop before 50 MB; the pieces nearest the road came first
      if (src && (i % 60 === 0 || done === urls.length)) src.postMessage({ type: 'prefetch-progress', done, total: urls.length, failed });
    }
    src?.postMessage({ type: 'prefetch-progress', done: urls.length, total: urls.length, failed, finished: true, full });
    trim(TILES, Math.max(MAX_TILES, urls.length + 1000));
  })());
});
