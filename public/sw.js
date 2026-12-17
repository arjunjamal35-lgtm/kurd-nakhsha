// Kurd Nakhsha service worker (v46): makes the app open and keep working without internet.
// - pages: always fresh from the internet, the last copy is used when there is no internet
// - built files, icons, sounds and voice clips: kept on the phone
// - map tiles (OpenFreeMap): the ones you have seen, plus "save the map for this route", kept on the phone
const STATIC = 'kn-static-v2';
const DATA = 'kn-data-v1';
const TILES = 'kn-tiles-v1';
const KEEP = [STATIC, DATA, TILES];
const MAX_TILES = 6000;
const MAX_STATIC = 400;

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

async function networkFirst(req, cacheName, fallbackKey) {
  const c = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    if (res.ok) c.put(fallbackKey || req, res.clone());
    return res;
  } catch (err) {
    const hit = await c.match(fallbackKey || req);
    if (hit) return hit;
    throw err;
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
  const fresh = fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; });
  if (hit) { fresh.catch(() => {}); return hit; }
  return fresh;
}
async function tile(req) {
  const c = await caches.open(TILES);
  const hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    await c.put(req, res.clone());
    if (++tileWrites % 200 === 0) trim(TILES, MAX_TILES);
  }
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'tiles.openfreemap.org') { e.respondWith(tile(req)); return; }
  if (url.origin !== location.origin) return;
  const p = url.pathname;
  if (req.mode === 'navigate') { e.respondWith(networkFirst(req, STATIC, '/')); return; }
  if (p === '/version.json' || p.startsWith('/api/stt') || p.startsWith('/api/geo') || p.startsWith('/api/resolve') || p.startsWith('/api/overpass')) return; // always live
  if (p === '/api/hazards' || p.endsWith('.json')) { e.respondWith(networkFirst(req, DATA)); return; }
  if (p.startsWith('/api/')) return;
  if (p.startsWith('/voice/')) { e.respondWith(staleWhileRevalidate(req, DATA)); return; }
  if (p.startsWith('/assets/') || p.startsWith('/sounds/') || /\.(png|webmanifest|js|mp4)$/.test(p)) {
    e.respondWith(cacheFirst(req, STATIC).then((r) => { if (Math.random() < 0.02) trim(STATIC, MAX_STATIC); return r; }));
  }
});

// "save the map for this route": the page sends the tile addresses, they are fetched slowly in the background
self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type !== 'prefetch-tiles' || !Array.isArray(d.urls)) return;
  const urls = d.urls.filter((u) => typeof u === 'string' && u.startsWith('https://tiles.openfreemap.org/')).slice(0, 5000);
  const src = e.source;
  e.waitUntil((async () => {
    const c = await caches.open(TILES);
    let done = 0, failed = 0;
    for (let i = 0; i < urls.length; i += 6) {
      await Promise.all(urls.slice(i, i + 6).map(async (u) => {
        try { if (!(await c.match(u))) { const r = await fetch(u); if (r.ok) await c.put(u, r); else failed++; } } catch { failed++; }
        done++;
      }));
      if (src && (i % 60 === 0 || done === urls.length)) src.postMessage({ type: 'prefetch-progress', done, total: urls.length, failed });
    }
    src?.postMessage({ type: 'prefetch-progress', done: urls.length, total: urls.length, failed, finished: true });
    trim(TILES, Math.max(MAX_TILES, urls.length + 1000));
  })());
});
