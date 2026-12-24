// v94: a Kurdish voice for the blind mode, made on the phone (no internet once downloaded).
// Voice model: "Homam Kurdish Voice" by Ayoob Nazi, CC BY-SA 4.0 — https://github.com/homam931/kurdish-asr-models
// Speaking code from the dengi-kurdi app.
//
// v96: each piece of a sentence (cut at . ، :) comes from, in this order: the phone's own copy of it, this app's own
// server (/api/kv, the same open model, about 1 s a piece, kept by Vercel's CDN; needs internet), or the voice
// downloaded to the phone (no internet; 2–4 times slower than speaking). Arabic is only the last resort (voice.js).
// Only loaded in the blind mode. The 73 MB download is optional, for use without internet.

const BASE = '/kv/1/';
const MODEL = `${BASE}voice.onnx`;
const SIZE = 61545996, CHUNK = 4194304, PARTS = Math.ceil(SIZE / CHUNK);
const FILES = ['worker.js', 'norm.js', 'ort/ort.wasm.min.js', 'ort/ort-wasm-simd-threaded.mjs', 'ort/ort-wasm-simd-threaded.wasm'].map((f) => BASE + f);
export const KV_MB = 73; // model 62 MB + speech program 11 MB
const MODEL_CACHE = 'kn-kv-model', AUDIO_CACHE = 'kn-kv-audio';
const RATE = 22050;
// [name, voice number in the model, pitch] — the same four voices as dengi-kurdi
// v95: ئارام is the default (Jamal chose it from the samples)
export const KV_VOICES = [['ئارام', 0, 1], ['شیلان', 10, 1], ['هێمن', 11, 1], ['ژینۆ', 9, 1.12]];
const DEFAULT_VOICE = 'ئارام';
export const KV_CREDIT = 'دەنگی کوردی: Homam Kurdish Voice، دروستکراوی Ayoob Nazi، بە مۆڵەتی CC BY-SA 4.0';
export const KV_LICENSE_URL = 'https://creativecommons.org/licenses/by-sa/4.0/';
export const KV_SOURCE_URL = 'https://github.com/homam931/kurdish-asr-models';

const LS = 'kw-kv';
const saved = (() => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch { return {}; } })();
const st = {
  status: saved.ready ? 'ready' : 'none', // none | downloading | checking | ready | error | unsupported
  // a voice picked in the menu stays; v94 kept its default (شیلان) without a mark, so that one moves to the new default
  progress: 0, voice: saved.chose && KV_VOICES.some((v) => v[0] === saved.voice) ? saved.voice : DEFAULT_VOICE, chose: !!saved.chose, hidden: !!saved.hidden, error: '', made: 0, slow: 0,
};
const store = () => { try { localStorage.setItem(LS, JSON.stringify({ ready: st.status === 'ready', voice: st.voice, chose: st.chose, hidden: st.hidden })); } catch { /* full */ } };
const subs = new Set();
const emit = () => subs.forEach((f) => { try { f({ ...st }); } catch { /* ignore */ } });
export const kvState = () => ({ ...st });
export const kvSubscribe = (f) => { subs.add(f); f({ ...st }); return () => subs.delete(f); };
// a phone with 2 GB of memory or less is not offered the voice (it needs about 500 MB while it makes sound)
export const kvSupported = () => typeof WebAssembly === 'object' && typeof caches !== 'undefined' && typeof Worker !== 'undefined' && !!globalThis.crypto?.subtle && !(navigator.deviceMemory && navigator.deviceMemory <= 2);
if (!kvSupported()) st.status = 'unsupported';

let active = false; // the blind mode is on
let serverDown = 0; // when the server last failed (it is not asked again for 60 s)
let worker = null, wready = null, nextId = 1;
const waits = new Map();
const mem = new Map(); // key -> Int16Array, the newest last (at most 300)
const queue = []; // { key, text, prio }
let busy = false;
let idleTimer = 0, crashes = 0; // the worker needs about 500 MB while it lives: it is closed after 45 s with nothing to make
const voiceOf = (name) => KV_VOICES.find((v) => v[0] === name) || KV_VOICES[0];

// ---------- the pieces a sentence is cut into (also what is kept on the phone) ----------
// Cut at full stops, commas and colons, so a street name, a distance or "the first:" is made once and used again
// in other sentences.
let Norm = null;
async function norm() {
  if (Norm) return Norm;
  if (!globalThis.Norm) {
    await new Promise((res, rej) => { const s = document.createElement('script'); s.src = `${BASE}norm.js`; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
  }
  Norm = globalThis.Norm;
  return Norm;
}
function piecesOf(text) {
  const out = [];
  for (const p of Norm.split(String(text || ''))) {
    for (let x of p.text.split(/(?<=[،:])\s*/)) {
      x = x.replace(/[.،:!؟]+$/, '').trim();
      if (x && /[ء-ۿ]/.test(x)) out.push(x);
    }
  }
  return out;
}
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
const keyOf = (piece) => `/kv-audio/1/${voiceOf(st.voice)[1]}/${hash(piece)}-${piece.length}`;

async function getPiece(key) {
  if (mem.has(key)) { const v = mem.get(key); mem.delete(key); mem.set(key, v); return v; }
  try {
    const c = await caches.open(AUDIO_CACHE);
    const r = await c.match(key);
    if (!r) return null;
    const v = new Int16Array(await r.arrayBuffer());
    remember(key, v);
    return v;
  } catch { return null; }
}
function remember(key, v) { mem.set(key, v); if (mem.size > 300) mem.delete(mem.keys().next().value); }

// ---------- this app's own server ----------
const pcmOfWav = (buf) => {
  const v = new DataView(buf);
  let o = 12;
  while (o + 8 <= buf.byteLength) { const id = String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3)); const n = v.getUint32(o + 4, true); if (id === 'data') return new Int16Array(buf.slice(o + 8, o + 8 + (n & ~1))); o += 8 + n + (n & 1); }
  return null;
};
// at most 2 questions to the server at a time, the nearest piece first (a sentence's pieces in order)
const asks = [];
let inFlight = 0;
function fromServer(piece) {
  if (navigator.onLine === false || Date.now() - serverDown < 60000) return Promise.resolve(null);
  return new Promise((res) => { asks.push({ piece, res }); nextAsk(); });
}
function nextAsk() {
  while (inFlight < 2 && asks.length) {
    const { piece, res } = asks.shift();
    inFlight++;
    askNow(piece).then(res, () => res(null)).finally(() => { inFlight--; nextAsk(); });
  }
}
async function askNow(piece) {
  if (Date.now() - serverDown < 60000) return null;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 10000);
  try {
    const r = await fetch(`/api/kv?v=${voiceOf(st.voice)[1]}&t=${encodeURIComponent(piece)}`, { signal: ctl.signal });
    if (!r.ok) { if (r.status >= 500 || r.status === 429) serverDown = Date.now(); return null; }
    const v = pcmOfWav(await r.arrayBuffer());
    return v && v.length ? v : null;
  } catch (e) {
    if (e?.name !== 'AbortError') serverDown = Date.now(); // no internet / server gone: not asked again for 60 s
    return null;
  } finally { clearTimeout(t); }
}
/** Drop the questions not sent yet (the search they were for was cleared or left). */
export function kvDrop() { const a = asks.splice(0); a.forEach((x) => x.res(null)); }
const making = new Map(); // key -> Promise<Int16Array|null> (pieces being fetched or made now)
function ensure(piece) {
  const key = keyOf(piece);
  if (making.has(key)) return making.get(key);
  const p = (async () => {
    const hit = await getPiece(key);
    if (hit) return hit;
    let v = await fromServer(piece);
    if (!v && st.status === 'ready') { kvWant(piece, -1); for (let i = 0; i < 60 && !v; i++) { await new Promise((r) => setTimeout(r, 250)); v = mem.get(key) || null; } }
    if (v) { remember(key, v); try { const c = await caches.open(AUDIO_CACHE); await c.put(key, new Response(v.buffer.slice(0), { headers: { 'Content-Type': 'application/octet-stream' } })); } catch { /* full */ } }
    return v || null;
  })();
  making.set(key, p);
  // v97: a piece that did not come (dropped, no internet) is asked for again at once the next time, not after 1 s
  const gone = () => { if (making.get(key) === p) making.delete(key); };
  p.then((v) => { if (v) setTimeout(gone, 1000); else gone(); }, gone);
  return p;
}
/** v96: a sentence's pieces, asked for now (the nearest first): { texts, pcm: [Promise<Int16Array|null>] }, or null. */
export async function kvPlan(text) {
  if (!active) return null;
  try { await norm(); } catch { return null; }
  const texts = piecesOf(text);
  if (!texts.length) return null;
  return { texts, pcm: texts.map(ensure), rate: RATE };
}
/** Start making a sentence before it is said (search results while the reader waits for typing to stop). */
export function kvWarm(text) { kvPlan(text).catch(() => {}); }

// ---------- the worker that makes the sound ----------
function startWorker() {
  if (worker) return wready;
  worker = new Worker(`${BASE}worker.js`);
  worker.onmessage = ({ data: d }) => {
    const w = waits.get(d.id ?? 'load');
    if (d.t === 'ready') { const l = waits.get('load'); waits.delete('load'); l?.res(true); return; }
    if (!w) return;
    waits.delete(d.id ?? 'load');
    if (d.t === 'pcm') w.res(d); else w.rej(new Error(d.what || 'error'));
  };
  worker.onerror = () => { const all = [...waits.values()]; waits.clear(); all.forEach((w) => w.rej(new Error('worker'))); stopWorker(); };
  wready = new Promise((res, rej) => { waits.set('load', { res, rej }); worker.postMessage({ t: 'load', check: false }); });
  wready.catch(() => {});
  return wready;
}
function stopWorker() { try { worker?.terminate(); } catch { /* ignore */ } worker = null; wready = null; busy = false; }
function make(text) {
  const [, sid, tone] = voiceOf(st.voice);
  const id = nextId++;
  return new Promise((res, rej) => { waits.set(id, { res, rej }); worker.postMessage({ t: 'say', id, text, voice: sid, tone, speed: 1.05 }); });
}

async function pump() {
  if (busy || !active || st.status !== 'ready' || !queue.length || crashes >= 2) return;
  busy = true;
  clearTimeout(idleTimer);
  try {
    await startWorker();
    while (active && queue.length && worker) {
      queue.sort((a, b) => a.prio - b.prio);
      const job = queue.shift();
      if (await getPiece(job.key)) continue;
      const d = await make(job.text + '.');
      const v = d.pcm;
      st.made++; st.slow = d.ms / Math.max(1, (v.length / RATE) * 1000); // how many times longer than the sound
      remember(job.key, v);
      try { const c = await caches.open(AUDIO_CACHE); await c.put(job.key, new Response(v.buffer.slice(0), { headers: { 'Content-Type': 'application/octet-stream' } })); } catch { /* storage full: kept in memory only */ }
      await new Promise((r) => setTimeout(r, 30)); // a breath for the page
    }
  } catch (e) {
    // the model could not run (memory, broken file): back to the Arabic voice for this session
    st.error = String(e?.message || e); stopWorker(); crashes++; emit();
    if (/missing|bad/.test(st.error)) { st.status = 'error'; store(); emit(); }
  }
  busy = false;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => { if (!busy) stopWorker(); }, 45000);
}
/** Make these sentences' pieces in the background (prio 0 = soon, 1 = the route, 2 = the fixed sentences). */
export async function kvWant(texts, prio = 0) {
  if (!active || st.status !== 'ready') return;
  try { await norm(); } catch { return; }
  for (const t of [].concat(texts)) {
    for (const p of piecesOf(t)) {
      const key = keyOf(p);
      const q = queue.find((x) => x.key === key);
      if (q) q.prio = Math.min(q.prio, prio);
      else if (!mem.has(key)) queue.push({ key, text: p, prio });
    }
  }
  if (queue.length > 600) queue.splice(0, queue.length - 600);
  pump();
}

/** The sentence in Kurdish as a WAV file when every piece of it is ready, or null (then say it the old way). */
export async function kvSentence(text) {
  if (!active || st.status !== 'ready') return null;
  try { await norm(); } catch { return null; }
  const ps = piecesOf(text);
  if (!ps.length) return null;
  const parts = [];
  let missing = false;
  for (const p of ps) { const v = await getPiece(keyOf(p)); if (!v) missing = true; else parts.push(v); }
  if (missing) { kvWant(text, 0); return null; }
  const gap = Math.round(RATE * 0.12);
  const n = parts.reduce((a, v) => a + v.length, 0) + gap * (parts.length - 1);
  const pcm = new Int16Array(n);
  let o = 0;
  parts.forEach((v, i) => { pcm.set(v, o); o += v.length + (i < parts.length - 1 ? gap : 0); });
  return wav(pcm);
}
function wav(s) {
  const h = new DataView(new ArrayBuffer(44)), w = (p, t) => [...t].forEach((c, i) => h.setUint8(p + i, c.charCodeAt(0)));
  w(0, 'RIFF'); h.setUint32(4, 36 + s.byteLength, true); w(8, 'WAVEfmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true);
  h.setUint32(24, RATE, true); h.setUint32(28, RATE * 2, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true); w(36, 'data'); h.setUint32(40, s.byteLength, true);
  return new Blob([h, s], { type: 'audio/wav' });
}

// ---------- download ----------
let dl = null;
/** Download the voice (or carry on where a broken download stopped). onStep(fraction) is called as it goes. */
export function kvDownload() {
  if (dl) return dl;
  if (!kvSupported()) return Promise.resolve(false);
  st.status = 'downloading'; st.error = ''; st.progress = 0; emit();
  dl = (async () => {
    try {
      try { await navigator.storage?.persist?.(); } catch { /* ignore */ }
      const c = await caches.open(MODEL_CACHE);
      for (const f of FILES) { if (!(await c.match(f))) { const r = await fetch(f, { cache: 'no-store' }); if (!r.ok) throw new Error('net'); await c.put(f, r); } }
      let have = 0;
      for (let i = 0; i < PARTS; i++) {
        const a = i * CHUNK, b = Math.min(SIZE, a + CHUNK) - 1, key = `${MODEL}?part=${i}`;
        const hit = await c.match(key);
        if (hit && (await hit.clone().arrayBuffer()).byteLength === b - a + 1) { have += b - a + 1; st.progress = have / SIZE; emit(); continue; }
        let buf = null;
        for (let tries = 0; tries < 3 && !buf; tries++) {
          try {
            const r = await fetch(MODEL, { headers: { Range: `bytes=${a}-${b}` }, cache: 'no-store' });
            if (r.status === 206) { const x = await r.arrayBuffer(); if (x.byteLength === b - a + 1) buf = x; }
            else if (r.ok) { // the server sent the whole file: keep its pieces from it
              const all = new Uint8Array(await r.arrayBuffer());
              if (all.length !== SIZE) throw new Error('size');
              for (let j = i; j < PARTS; j++) { const s = j * CHUNK; await c.put(`${MODEL}?part=${j}`, new Response(all.slice(s, Math.min(SIZE, s + CHUNK)))); }
              have = SIZE; i = PARTS; buf = true; break;
            } else throw new Error('net');
          } catch (e) { if (tries === 2) throw e; await new Promise((r) => setTimeout(r, 1500 * (tries + 1))); }
        }
        if (buf && buf !== true) { await c.put(key, new Response(buf)); have += b - a + 1; }
        st.progress = have / SIZE; emit();
      }
      st.status = 'checking'; emit();
      // the worker puts the pieces together and checks them (a broken piece is thrown away and downloaded again)
      const w = new Worker(`${BASE}worker.js`);
      const ok = await new Promise((res) => {
        w.onmessage = ({ data: d }) => res(d.t === 'ready' ? true : d.what || 'error');
        w.onerror = () => res('error');
        w.postMessage({ t: 'check' });
      });
      w.terminate();
      if (ok !== true) {
        if (ok === 'bad' || ok === 'missing') for (let i = 0; i < PARTS; i++) await c.delete(`${MODEL}?part=${i}`);
        throw new Error(ok);
      }
      st.status = 'ready'; st.progress = 1; store(); emit();
      if (active) bank();
      return true;
    } catch (e) {
      st.status = 'error'; st.error = String(e?.message || e); store(); emit();
      return false;
    } finally { dl = null; }
  })();
  return dl;
}
/** Remove the voice and everything made with it. */
export async function kvRemove() {
  stopWorker(); queue.length = 0; mem.clear();
  try { await caches.delete(MODEL_CACHE); await caches.delete(AUDIO_CACHE); } catch { /* ignore */ }
  st.status = kvSupported() ? 'none' : 'unsupported'; st.progress = 0; store(); emit();
}
export function kvSetVoice(name) {
  if (!KV_VOICES.some((v) => v[0] === name) || name === st.voice) return;
  st.voice = name; st.chose = true; queue.length = 0; store(); emit();
  if (active) bank();
}
export function kvHide(on = true) { st.hidden = on; store(); emit(); }

// the fixed sentences: made once, right after the download (and again for another voice)
let bankTexts = [], bankLast = [];
export function kvBank(texts, last = []) { bankTexts = texts; bankLast = last; if (active) bank(); }
function bank() { if (st.status === 'ready' && bankTexts.length) { kvWant(bankTexts, 2); kvWant(bankLast, 3); } }

/** The blind mode turned on or off: the worker (and its memory) only lives while it is on. */
let warmedAt = 0;
export function kvActive(on) {
  active = !!on;
  if (!active) { stopWorker(); queue.length = 0; mem.clear(); making.clear(); return; }
  // wake one server instance (its first answer after a quiet time takes a few seconds), at most every 10 minutes
  if (navigator.onLine !== false && Date.now() - warmedAt > 600000) { warmedAt = Date.now(); fetch(`/api/kv?v=${voiceOf(st.voice)[1]}&t=${encodeURIComponent('ئامادەیە')}&w=${Date.now() % 100000}`).catch(() => {}); }
  if (st.status === 'ready') bank();
}
/** A sample of the chosen voice (for the settings): from the server, or made on the phone. */
export async function kvSample(text) {
  const was = active; active = true;
  try {
    const plan = await kvPlan(text);
    if (!plan) return null;
    const parts = await Promise.all(plan.pcm);
    if (parts.some((v) => !v)) return null;
    const { wavOf } = await import('./voice.js');
    return wavOf(parts, RATE);
  } finally { if (!was) kvActive(false); }
}
