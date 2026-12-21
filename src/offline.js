// v52: the whole map of Iraq on the phone, for driving without internet — Android app only.
// v53: the same download also brings the roads (routes without internet) and the place names
//      (search without internet). See offlineSearch() and offlineRoute() at the end.
// The website itself never uses any of this: everything here is off unless the page runs inside
// the Android app (build 7 or newer, which has the KnOffline plugin) and the map was downloaded.
//
// How it works
// - The big file (iraq.pmtiles, all of Iraq to street level) is built once a month on GitHub
//   (.github/workflows/iraq-map.yml) and kept where public/offline-map.json says ("base").
// - The app downloads it with its own Android code (KnOffline.java) into the app's private storage,
//   together with the map style, the icons and the Arabic + Latin letters from OpenFreeMap.
// - The map then loads its style from "knmap://style": with internet it still shows the live map
//   pieces from OpenFreeMap exactly as before; without internet (or when they don't come in 3.5 s)
//   it takes them from the file on the phone.

const NATIVE = typeof window !== 'undefined' && !!window.Capacitor?.isNativePlatform?.();
const plugin = (() => {
  if (!NATIVE) return null;
  const C = window.Capacitor;
  try { if (!C.isPluginAvailable?.('KnOffline')) return null; } catch { return null; }
  try { if (C.Plugins?.KnOffline) return C.Plugins.KnOffline; } catch { /* ignore */ }
  try { if (C.registerPlugin) return C.registerPlugin('KnOffline'); } catch { /* ignore */ }
  return null;
})();

export const offlineSupported = !!plugin;
export const OFM_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
const OFM_TILEJSON = 'https://tiles.openfreemap.org/planet';
const FLAG = 'kn-offmap'; // set while a finished map file is on the phone
const ROADS = 'kn-offroads'; // v53: set while the roads file is on the phone and this phone can use it
const PLACES = 'kn-offplaces'; // v53: set while the place names are on the phone
const TPL = 'kn-ofm-tiles'; // the live OpenFreeMap tile address (it changes every week)
// Kurdish/Arabic letters and their joined shapes, Latin letters, and the invisible joiners (200C/200D)
const RANGES = [0, 256, 1536, 1792, 2048, 8192, 64256, 64512, 64768, 65024];
const IRAQ = { w: 38.7, s: 29.0, e: 48.8, n: 37.4 };
const NET_WAIT = 3500;

export function offlineReady() {
  if (!plugin) return false;
  try { return !!localStorage.getItem(FLAG); } catch { return false; }
}
const setKey = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* ignore */ } };
const setFlag = (v) => setKey(FLAG, v);
const hasKey = (k) => { try { return !!localStorage.getItem(k); } catch { return false; } };
// remember what the phone has, so search and routes know at once without asking the plugin
function remember(s) {
  const ready = !!s?.ready;
  const ver = ready ? String(s.version || '1') : null;
  // v74: a new map file (monthly update) or a removed one: open the file again, so old positions are not read from it
  try { if (ver !== localStorage.getItem(FLAG)) pm = null; } catch { pm = null; }
  setFlag(ver);
  setKey(ROADS, ready && s.has?.roads && s.routing ? '1' : null);
  setKey(PLACES, ready && s.has?.places ? '1' : null);
}

const b64 = (s) => { const bin = atob(s || ''); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
const text = (u) => new TextDecoder().decode(u);
const fileName = (s) => s.replace(/[^A-Za-z0-9._@-]/g, '');
const glyphName = (stack, range) => fileName(`g_${stack}_${range}.pbf`);

// v53: keep the notes above right from the start, also when the download ends with the menu closed
if (plugin) {
  setTimeout(() => {
    Promise.resolve(plugin.status()).then(remember).catch(() => {});
    try { Promise.resolve(plugin.addListener('progress', remember)).catch(() => {}); } catch { /* ignore */ }
  }, 0);
}

/* ---------------- reading the file on the phone ---------------- */
class NativeSource {
  getKey() { return 'kn-iraq'; }
  async getBytes(offset, length) {
    const r = await plugin.read({ offset, length });
    const u = b64(r.data);
    return { data: u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) };
  }
}
// the reader is only loaded inside the Android app, so the website does not grow
// (declared with var: remember() above may run first and clears it when the file changes)
var pm = null; // eslint-disable-line no-var
const pack = () => (pm ||= import('pmtiles').then(({ PMTiles }) => new PMTiles(new NativeSource())));
async function readExtra(name) { const r = await plugin.readFile({ name }); return b64(r.data); }

async function netGet(url, signal, ms = NET_WAIT) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  const stop = () => ac.abort();
  signal?.addEventListener('abort', stop);
  try {
    const res = await fetch(url, { signal: ac.signal });
    if (!res.ok) throw new Error(`http ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  } finally { clearTimeout(t); signal?.removeEventListener('abort', stop); }
}
const online = () => navigator.onLine !== false;

/* ---------------- one address scheme for everything the offline map needs ---------------- */
let meta = null; // { glyphs, sprite, ne2 } original addresses, from the saved style
async function buildStyle() {
  const style = JSON.parse(text(await readExtra('style.json')));
  meta = { glyphs: style.glyphs, sprite: typeof style.sprite === 'string' ? style.sprite : null, ne2: style.sources?.ne2_shaded?.tiles?.[0] || null };
  await (await pack()).getHeader(); // fails here (and the live map is used) if the file is broken
  // the live tile address: refreshed when there is internet, otherwise the one saved with the download
  let tpl = null;
  try { tpl = localStorage.getItem(TPL); } catch { /* ignore */ }
  if (!tpl) { try { tpl = JSON.parse(text(await readExtra('planet.json'))).tiles?.[0] || null; } catch { /* ignore */ } }
  meta.tiles = tpl;
  if (online()) fetch(OFM_TILEJSON).then((r) => r.json()).then((j) => { if (j?.tiles?.[0]) { meta.tiles = j.tiles[0]; try { localStorage.setItem(TPL, j.tiles[0]); } catch { /* ignore */ } } }).catch(() => {});
  const omt = style.sources?.openmaptiles || {};
  style.sources.openmaptiles = { type: 'vector', tiles: ['knmap://tiles/{z}/{x}/{y}'], minzoom: 0, maxzoom: 14, attribution: omt.attribution || '© OpenMapTiles © OpenStreetMap' };
  if (meta.ne2) style.sources.ne2_shaded = { ...style.sources.ne2_shaded, tiles: ['knmap://ne2/{z}/{x}/{y}'] };
  delete style.sources.ne2_shaded?.url;
  if (meta.glyphs) style.glyphs = 'knmap://glyphs/{fontstack}/{range}.pbf';
  if (meta.sprite) style.sprite = 'knmap://sprite/s';
  return style;
}

async function vectorTile(z, x, y, signal) {
  const fromPack = async () => { try { const r = await (await pack()).getZxy(z, x, y, signal); return r ? new Uint8Array(r.data) : null; } catch { return null; } };
  const fromNet = () => (meta?.tiles ? netGet(meta.tiles.replace('{z}', z).replace('{x}', x).replace('{y}', y), signal) : Promise.reject(new Error('no address')));
  if (!online()) {
    const p = await fromPack(); if (p) return p;
    try { return await fromNet(); } catch { return new Uint8Array(); } // e.g. a piece seen before, outside Iraq
  }
  try { return await fromNet(); } catch {
    const p = await fromPack(); return p || new Uint8Array();
  }
}

async function handler(params, abortController) {
  const url = params.url;
  const signal = abortController?.signal;
  let m;
  if (url === 'knmap://style') {
    try { return { data: await buildStyle() }; } catch {
      setFlag(null); // the file is gone or broken: use the live map from now on
      const res = await fetch(OFM_STYLE);
      return { data: await res.json() };
    }
  }
  if ((m = /^knmap:\/\/tiles\/(\d+)\/(\d+)\/(\d+)/.exec(url))) return { data: await vectorTile(+m[1], +m[2], +m[3], signal) };
  if ((m = /^knmap:\/\/glyphs\/([^/]+)\/(\d+)-\d+\.pbf/.exec(url))) {
    const stack = decodeURIComponent(m[1]);
    try { return { data: (await readExtra(glyphName(stack, m[2]))).buffer }; } catch { /* not saved */ }
    if (online() && meta?.glyphs) { try { return { data: (await netGet(meta.glyphs.replace('{fontstack}', encodeURIComponent(stack)).replace('{range}', `${m[2]}-${+m[2] + 255}`), signal, 8000)).buffer }; } catch { /* fall through */ } }
    return { data: new ArrayBuffer(0) }; // letters we don't have: those labels are simply left out
  }
  if ((m = /^knmap:\/\/sprite\/s(@2x)?\.(json|png)/.exec(url))) {
    const name = `sprite${m[1] || ''}.${m[2]}`;
    let u = null;
    try { u = await readExtra(name); } catch {
      if (meta?.sprite) u = await netGet(`${meta.sprite}${m[1] || ''}.${m[2]}`, signal, 8000);
    }
    if (!u) throw new Error('sprite');
    return { data: m[2] === 'json' ? JSON.parse(text(u)) : u.buffer };
  }
  if ((m = /^knmap:\/\/ne2\/(\d+)\/(\d+)\/(\d+)/.exec(url))) {
    try { return { data: (await readExtra(`ne2_${m[1]}_${m[2]}_${m[3]}.png`)).buffer }; } catch { /* not saved */ }
    if (meta?.ne2) return { data: (await netGet(meta.ne2.replace('{z}', m[1]).replace('{x}', m[2]).replace('{y}', m[3]), signal, 8000)).buffer };
    throw new Error('ne2');
  }
  throw new Error(`unknown ${url}`);
}

let registered = false;
// called by map.js before the map is made; returns the style address to use
export function offlineStyleUrl(maplibregl) {
  if (!offlineReady()) return null;
  if (!registered) { maplibregl.addProtocol('knmap', handler); registered = true; }
  return 'knmap://style';
}

/* ---------------- the download (menu → "نەخشەی عێراق بۆ بێ ئینتەرنێت") ---------------- */
const tileOf = (lat, lng, z) => {
  const n = 2 ** z;
  const x = Math.floor(((lng + 180) / 360) * n);
  const r = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return [Math.min(n - 1, Math.max(0, x)), Math.min(n - 1, Math.max(0, y))];
};

// the small files that go with the map: style, icons, letters, the shaded hills seen from far away
async function extrasFor() {
  const sr = await plugin.fetchText({ url: OFM_STYLE });
  if (sr.status !== 200 || !sr.text) throw new Error('style');
  const style = JSON.parse(sr.text);
  const list = [{ url: OFM_STYLE, name: 'style.json' }, { url: OFM_TILEJSON, name: 'planet.json' }];
  const fonts = new Set(['Noto Sans Regular']);
  for (const l of style.layers || []) { const f = l.layout?.['text-font']; if (Array.isArray(f)) f.forEach((x) => typeof x === 'string' && fonts.add(x)); }
  if (style.glyphs) for (const f of fonts) for (const r of RANGES) list.push({ url: style.glyphs.replace('{fontstack}', encodeURIComponent(f)).replace('{range}', `${r}-${r + 255}`), name: glyphName(f, r) });
  if (typeof style.sprite === 'string') for (const s of ['', '@2x']) for (const ext of ['json', 'png']) list.push({ url: `${style.sprite}${s}.${ext}`, name: `sprite${s}.${ext}` });
  const ne2 = style.sources?.ne2_shaded?.tiles?.[0];
  if (ne2) {
    const maxz = Math.min(6, style.sources.ne2_shaded.maxzoom ?? 6);
    for (let z = 0; z <= maxz; z++) {
      const [x0, y0] = tileOf(IRAQ.n, IRAQ.w, z), [x1, y1] = tileOf(IRAQ.s, IRAQ.e, z);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) list.push({ url: ne2.replace('{z}', z).replace('{x}', x).replace('{y}', y), name: `ne2_${z}_${x}_${y}.png` });
    }
  }
  return list;
}

// what is on the server: { version, size, url, files:[{url,name,size,sha256,gz,kind}] }
// (v52 put only the map there: { version, file, size, sha256 } — that still works)
const NAMES = { map: 'iraq.pmtiles', roads: 'roads.tar', places: 'places.tsv' };
const safe = (f) => typeof f === 'string' && /^[A-Za-z0-9._-]+$/.test(f);
export async function offlineInfo() {
  if (!plugin) return null;
  const cfg = await (await fetch('/offline-map.json', { cache: 'no-cache' })).json();
  const base = String(cfg?.base || '').replace(/\/+$/, '');
  if (!/^https:\/\//.test(base)) return { notReady: true };
  const r = await plugin.fetchText({ url: `${base}/iraq-map.json` });
  if (r.status !== 200) return { notReady: true };
  const m = JSON.parse(r.text);
  if (!safe(m?.file) || !(m.size > 0)) return { notReady: true };
  const files = [];
  for (const f of Array.isArray(m.files) ? m.files : []) {
    const name = NAMES[f?.kind];
    if (!name || !safe(f.file) || !(f.size > 0) || files.some((x) => x.name === name)) continue;
    files.push({ kind: f.kind, url: `${base}/${f.file}`, name, size: f.size, sha256: f.sha256 || '', gz: !!f.gz });
  }
  if (!files.some((x) => x.kind === 'map')) files.unshift({ kind: 'map', url: `${base}/${m.file}`, name: NAMES.map, size: m.size, sha256: m.sha256 || '', gz: false });
  const size = files.reduce((n, f) => n + f.size, 0);
  return { version: m.version, size, url: `${base}/${m.file}`, mapSize: m.size, sha256: m.sha256 || '', files };
}

export async function offlineStatus() {
  if (!plugin) return null;
  const s = await plugin.status();
  remember(s);
  return s;
}

export async function offlineStart(info) {
  const extras = await extrasFor();
  const s = await plugin.status().catch(() => ({}));
  const version = String(info.version || '');
  // the app of v52 (build 7) can only take the map: give it that alone
  if (!s?.has) return plugin.start({ url: info.url, size: info.mapSize || info.size, version, sha256: info.sha256 || '', extras });
  const files = info.files.map(({ url, name, size, sha256, gz }) => ({ url, name, size, sha256, gz }));
  return plugin.start({ version, files, extras });
}

export const offlineStop = () => plugin?.stop();
export async function offlineRemove() { const r = await plugin?.remove(); remember(null); return r; }
export function onOfflineProgress(fn) {
  if (!plugin?.addListener) return () => {};
  // v57: if the menu closes before Android has added the listener, take it off as soon as it is added
  let h = null, dead = false;
  Promise.resolve(plugin.addListener('progress', (s) => { remember(s); if (!dead) fn(s); }))
    .then((x) => { h = x; if (dead) h?.remove?.(); }).catch(() => {});
  return () => { dead = true; h?.remove?.(); };
}

/* ---------------- v53: search without internet ---------------- */
export const offlinePlacesReady = () => !!plugin && offlineReady() && hasKey(PLACES);
const KIND_EMOJI = { fuel: '⛽', hospital: '🏥', pharmacy: '💊', food: '🍽️', bank: '🏧', mosque: '🕌', parking: '🅿️' };
const IMP = { city: 0.8, town: 0.6, suburb: 0.4, village: 0.4 };
// the same shape as the online search results: { id, name, address, pos, names, imp }
export async function offlineSearch(q, near, cat = '') {
  if (!offlinePlacesReady()) return [];
  const [lat, lon] = near;
  let r;
  try { r = await plugin.search({ q: String(q || '').slice(0, 120), cat, lat, lon, limit: cat ? 12 : 20 }); } catch { return []; }
  return (r?.items || []).map((x) => {
    const names = [x.name, x.ckb, x.ar, x.en].filter(Boolean);
    return { id: `off:${x.kind}:${x.lat},${x.lon}`, name: x.name, address: x.near || '', pos: [+x.lat, +x.lon], names: [...new Set(names)], imp: IMP[x.kind] || 0, emoji: KIND_EMOJI[x.kind], offline: true, ...(cat ? { isCat: true } : {}) };
  });
}

/* ---------------- v53: routes without internet ---------------- */
export const offlineRoadsReady = () => !!plugin && offlineReady() && hasKey(ROADS);
// q is the same Valhalla question the app sends to the truck server; the answer has the same (OSRM) shape
export async function offlineRoute(q) {
  if (!offlineRoadsReady()) throw new Error('route');
  const r = await plugin.route({ request: JSON.stringify(q) });
  const d = JSON.parse(r.json);
  if (d.code !== 'Ok' || !d.routes?.length) throw new Error('route');
  return d;
}
