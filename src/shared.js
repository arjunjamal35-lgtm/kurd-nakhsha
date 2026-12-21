// Shared live reports between all users (Firebase Firestore).
// Turned on by putting the Firebase web config in public/firebase.json — no rebuild needed.
let api = null;

export async function initShared() {
  if (api) return api;
  try {
    const r = await fetch('/firebase.json', { cache: 'no-cache' });
    if (!r.ok) return null;
    const cfg = await r.json();
    if (!cfg.apiKey || !cfg.projectId) return null;
    const [{ initializeApp }, fs] = await Promise.all([import('firebase/app'), import('firebase/firestore')]);
    const app = initializeApp(cfg);
    // v43: inside the Android app (WebView) use plain long polling for the live connection: the default
    // streaming channel can stay silent in a WebView, and then shared reports never arrive
    const native = typeof window !== 'undefined' && !!window.Capacitor?.isNativePlatform?.();
    let db;
    try { db = native ? fs.initializeFirestore(app, { experimentalForceLongPolling: true }) : fs.getFirestore(app); } catch { db = fs.getFirestore(app); }
    api = { app, db, fs, adminEmail: (cfg.adminEmail || '').toLowerCase() };
    return api;
  } catch { return null; }
}

// v46: one list of report types and their choices, shared by the app and checked again by firestore.rules
export const REPORT_SUBS = {
  traffic: ['قەرەباڵغی مامناوەند', 'قەرەباڵغی زۆر', 'وەستاو'],
  police: ['دیار', 'شاراوە', 'لای بەرامبەر'],
  crash: ['بچووک', 'گەورە', 'لای بەرامبەر'],
  hazard: ['شت لەسەر ڕێگا', 'چاڵ', 'ئۆتۆمبێلی وەستاو', 'ئاژەڵ', 'تەم/بەفر'],
  closure: ['ڕێگا داخراوە', 'کاری ڕێگا'],
  checkpoint: ['خاڵی پشکنین', 'سەیطەرە'],
  camera: ['کامێرای خێرایی', 'کامێرای ترافیک لایت', 'کامێرای مۆبایل'],
  bump: ['تاسەی ئاسایی', 'تاسەی بەرز', 'چەند تاسەیەک'],
  wait: ['بێ وەستان', 'کەمتر لە ١٠ خولەک', '١٠–٣٠ خولەک', 'زیاتر لە ٣٠ خولەک'],
};
const LONG = ['camera', 'bump', 'checkpoint'];
const TWO_DAYS = 2 * 864e5;

// anything read from the cloud is checked before the app uses it
function clean(d) {
  const x = d.data();
  const type = String(x.type || '');
  if (!REPORT_SUBS[type]) return null;
  const lat = +x.lat, lng = +x.lng;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const sub = typeof x.sub === 'string' ? x.sub.slice(0, 40) : '';
  const limit = Number.isInteger(x.limit) && x.limit >= 5 && x.limit <= 140 ? x.limit : 0;
  return { id: `f${d.id}`, fid: d.id, type, sub, ...(limit ? { limit } : {}), pos: [lat, lng], t: x.createdAt?.toMillis?.() || Date.now(),
    expiresAt: +x.expiresAt || 0, up: Math.max(0, +x.up || 0), down: Math.max(0, +x.down || 0), source: 'cloud' };
}

// v46: two listeners instead of one.
// 1) short-lived reports (traffic, police ...): only those that end within the next two days
// 2) cameras, bumps and checkpoints: also kept on the phone, so they show at once and without internet
const PERM_KEY = 'kw-cloud-perm';
// v53 (Android app): the short-lived reports are kept on the phone too, so the last ones seen still show without internet
const TEMP_KEY = 'kw-cloud-temp';
const NATIVE = typeof window !== 'undefined' && !!window.Capacitor?.isNativePlatform?.();
// v53 (Android app): reports made with no internet wait on the phone and are sent when it comes back
const OUTBOX = 'kw-outbox';
const readList = (k) => { try { const c = JSON.parse(localStorage.getItem(k)); return Array.isArray(c?.items) ? c.items : []; } catch { return []; } };
const writeList = (k, items) => { try { localStorage.setItem(k, JSON.stringify({ at: Date.now(), items })); } catch { /* storage full */ } };
const outboxItems = () => readList(OUTBOX).filter((x) => x.end > Date.now());
let outboxChanged = () => {};
export function watchReports(onData, onError) {
  if (!api) return () => {};
  const { db, fs } = api;
  let temp = NATIVE ? readList(TEMP_KEY).filter((r) => r.expiresAt > Date.now()) : [], perm = readList(PERM_KEY);
  const waiting = () => outboxItems().map((x) => ({ id: `o${x.t}`, type: x.type, sub: x.sub, ...(x.limit ? { limit: x.limit } : {}), pos: [x.lat, x.lng], t: x.t, expiresAt: x.end, up: 0, down: 0, source: 'outbox' }));
  const emit = () => onData([...temp.filter((r) => !r.expiresAt || r.expiresAt > Date.now()), ...perm, ...waiting()]);
  outboxChanged = emit;
  let stopTemp = () => {}, stopPerm = () => {};
  const start = () => {
    stopTemp(); stopPerm();
    const now = Date.now();
    const q1 = fs.query(fs.collection(db, 'reports'), fs.where('expiresAt', '>', now), fs.where('expiresAt', '<', now + TWO_DAYS), fs.limit(3000));
    stopTemp = fs.onSnapshot(q1, (snap) => {
      // v53: an empty answer from the phone's own cache (no internet yet) must not wipe what was seen before
      if (snap.metadata?.fromCache && snap.empty) return;
      temp = snap.docs.map(clean).filter(Boolean); emit();
      if (NATIVE) writeList(TEMP_KEY, temp);
    }, (e) => onError?.(e));
    // v74: newest first, so when there are more than 5,000 cameras and bumps it is the oldest that are left out (not the newest)
    const q2 = fs.query(fs.collection(db, 'reports'), fs.where('expiresAt', '>=', now + TWO_DAYS), fs.orderBy('expiresAt', 'desc'), fs.limit(5000));
    stopPerm = fs.onSnapshot(q2, (snap) => {
      if (snap.metadata?.fromCache && snap.empty) return; // v53: keep the cameras kept on the phone
      perm = snap.docs.map(clean).filter((r) => r && LONG.includes(r.type));
      emit();
      writeList(PERM_KEY, perm);
    }, () => {});
  };
  if (perm.length || temp.length || outboxItems().length) emit();
  start();
  flushOutbox();
  const back = () => flushOutbox();
  window.addEventListener('online', back);
  const again = setInterval(start, 6 * 3600e3); // the "next two days" window moves with time
  return () => { clearInterval(again); stopTemp(); stopPerm(); window.removeEventListener('online', back); outboxChanged = () => {}; };
}
export function forgetCloudItem(fid) {
  for (const k of [PERM_KEY, TEMP_KEY]) {
    try { const c = JSON.parse(localStorage.getItem(k)); if (c?.items) { c.items = c.items.filter((r) => r.fid !== fid); localStorage.setItem(k, JSON.stringify(c)); } } catch { /* ignore */ }
  }
}

function reportDoc(fs, { type, sub, limit, lat, lng, end }) {
  const doc = { type, sub: sub || '', lat, lng, createdAt: fs.serverTimestamp(), expiresAt: end, ttlAt: fs.Timestamp.fromMillis(end), up: 0, down: 0 };
  if (limit) doc.limit = limit;
  return doc;
}

// v68: the person who added a report can remove it for everyone. A random secret stays on this phone; the
// report only carries its SHA-256 ("own"), and firestore.rules lets whoever knows the secret end the report.
const MINE = 'kw-mine';
const mineMap = () => { try { const m = JSON.parse(localStorage.getItem(MINE)); return m && typeof m === 'object' ? m : {}; } catch { return {}; } };
const saveMine = (m) => { try { const k = Object.keys(m); if (k.length > 300) k.slice(0, k.length - 300).forEach((x) => delete m[x]); localStorage.setItem(MINE, JSON.stringify(m)); } catch { /* storage full */ } };
export const isMine = (fid) => !!fid && !!mineMap()[fid];
const newSecret = () => { const b = new Uint8Array(16); crypto.getRandomValues(b); return [...b].map((x) => x.toString(16).padStart(2, '0')).join(''); };
async function sha256(text) { return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))); }
// writes the report with its owner hash; if the published rules are still the old ones (no "own"), without it
async function writeReport(fs, db, x) {
  const ref = fs.doc(fs.collection(db, 'reports'));
  const doc = reportDoc(fs, x);
  let secret = null;
  try { if (crypto?.subtle) { secret = newSecret(); doc.own = fs.Bytes.fromUint8Array(await sha256(secret)); } } catch { secret = null; delete doc.own; }
  if (secret) { const m = mineMap(); m[ref.id] = secret; saveMine(m); } // before the write, so the card shows "delete" at once
  try { await fs.setDoc(ref, doc); }
  catch (e) {
    if (secret) { const m = mineMap(); delete m[ref.id]; saveMine(m); }
    if (!secret || !/permission/i.test(String(e?.code || e))) throw e;
    delete doc.own; // rules not published yet: the report is still shared, only without the owner's delete
    await fs.setDoc(ref, doc);
  }
  return ref.id;
}
export async function removeMine(fid) {
  const { db, fs } = api;
  const secret = mineMap()[fid];
  if (!secret) { const e = new Error('not mine'); e.code = 'not-mine'; throw e; }
  const end = Date.now() - 120000; // a little in the past, so a phone clock that runs fast still counts as "now"
  await fs.updateDoc(fs.doc(db, 'reports', fid), { secret, expiresAt: end, ttlAt: fs.Timestamp.fromMillis(end) });
  const m = mineMap(); delete m[fid]; saveMine(m);
  forgetCloudItem(fid);
}
// a report still waiting on the phone (no internet yet): just take it off the list
export function removeQueued(t) { writeList(OUTBOX, outboxItems().filter((y) => y.t !== t)); outboxChanged(); }
export async function addReport({ type, sub, limit, pos, ttlMs }) {
  const { db, fs } = api;
  const x = { type, sub: sub || '', limit: limit || 0, lat: +pos[0].toFixed(6), lng: +pos[1].toFixed(6), end: Math.round(Date.now() + ttlMs), t: Date.now() };
  // v53 (Android app): no internet: keep it on the phone and send it when the internet is back
  if (NATIVE && navigator.onLine === false) {
    writeList(OUTBOX, [...outboxItems(), x].slice(-50));
    outboxChanged();
    return { queued: true };
  }
  const fid = await writeReport(fs, db, x);
  return { queued: false, fid };
}
let flushing = false;
async function flushOutbox() {
  if (!api || flushing || navigator.onLine === false) return;
  const list = outboxItems();
  if (!list.length) { if (readList(OUTBOX).length) writeList(OUTBOX, []); return; }
  flushing = true;
  const { db, fs } = api;
  try {
    for (const x of list) {
      try { await writeReport(fs, db, x); }
      catch (e) {
        // v74: a report the server refuses (outside the map's area, for example) is dropped, so it no longer
        // holds back every report queued after it; any other error (no connection) waits for next time
        if (!/permission|invalid-argument/i.test(String(e?.code || e))) throw e;
      }
      writeList(OUTBOX, outboxItems().filter((y) => y.t !== x.t)); // sent (or refused): take it off the list at once
      outboxChanged();
    }
  } catch { /* still no connection: try again next time */ } finally { flushing = false; }
}

// one vote per phone for each report
const VOTED = 'kw-voted';
export function alreadyVoted(fid) { try { return (JSON.parse(localStorage.getItem(VOTED)) || []).includes(fid); } catch { return false; } }
export async function voteReport(fid, kind, extendMs, oldEnd = 0) {
  const { db, fs } = api;
  if (alreadyVoted(fid)) { const e = new Error('voted'); e.code = 'voted'; throw e; }
  const patch = { [kind]: fs.increment(1) };
  if (extendMs) { // never make a report end sooner than it already would
    const end = Math.round(Math.max(oldEnd, Date.now() + extendMs));
    if (end > oldEnd) { patch.expiresAt = end; patch.ttlAt = fs.Timestamp.fromMillis(end); }
  }
  await fs.updateDoc(fs.doc(db, 'reports', fid), patch);
  try { const l = JSON.parse(localStorage.getItem(VOTED)) || []; l.push(fid); localStorage.setItem(VOTED, JSON.stringify(l.slice(-500))); } catch { /* ignore */ }
}

// ---- live trip sharing (v46): the phone writes its place every 20 s, anyone with the link can watch ----
export async function startTrip(info) {
  const { db, fs } = api;
  const id = (crypto.randomUUID?.() || `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`).replace(/-/g, '').slice(0, 20);
  await fs.setDoc(fs.doc(db, 'trips', id), { ...tripDoc(info), startedAt: fs.serverTimestamp() });
  return id;
}
const tripDoc = (x) => ({ lat: +x.pos[0].toFixed(5), lng: +x.pos[1].toFixed(5), dest: String(x.dest || '').slice(0, 60), eta: Math.round(x.eta || 0), left: Math.round(x.left || 0), at: Date.now(), until: Math.round(x.until), done: !!x.done });
export async function updateTrip(id, info) {
  const { db, fs } = api;
  await fs.updateDoc(fs.doc(db, 'trips', id), tripDoc(info));
}
export function watchTrip(id, cb) {
  if (!api) return () => {};
  const { db, fs } = api;
  return fs.onSnapshot(fs.doc(db, 'trips', id), (d) => cb(d.exists() ? d.data() : null), () => cb(null));
}

/* ---------- admin: sign in with Google, delete wrong cameras/bumps for everyone ---------- */
let authMod = null;
async function auth() {
  if (!authMod) {
    const m = await import('firebase/auth');
    authMod = { m, auth: m.getAuth(api.app) };
  }
  return authMod;
}
export const adminEmail = () => api?.adminEmail || '';

export async function onAdmin(cb) {
  if (!api) return () => {};
  const { m, auth: a } = await auth();
  return m.onAuthStateChanged(a, (u) => cb(u && u.email && u.email.toLowerCase() === api.adminEmail ? u.email : u ? `not:${u.email}` : null));
}
export async function adminSignIn() {
  const { m, auth: a } = await auth();
  const provider = new m.GoogleAuthProvider();
  try { await m.signInWithPopup(a, provider); }
  catch (e) {
    if (/popup|operation-not-supported/.test(e.code || '')) await m.signInWithRedirect(a, provider);
    else throw e;
  }
}
export async function adminSignOut() { const { m, auth: a } = await auth(); await m.signOut(a); }

export async function deleteReport(fid) {
  const { db, fs } = api;
  await fs.deleteDoc(fs.doc(db, 'reports', fid));
  // phones that keep cameras/bumps saved learn about the delete from this list
  await fs.setDoc(fs.doc(db, 'removed', `cloud_${fid}`), { key: `cloud:${fid}`, type: 'cloud', at: fs.serverTimestamp() }).catch(() => {});
  forgetCloudItem(fid);
}
// cameras/bumps that are not in the database (OpenStreetMap / hazards.json) are removed by listing them in "removed"
export const hazardKey = (r) => `${r.type}@${r.pos[0].toFixed(5)},${r.pos[1].toFixed(5)}`;
export async function removeHazard(r) {
  const { db, fs } = api;
  const key = hazardKey(r);
  await fs.setDoc(fs.doc(db, 'removed', key.replace(/[/.]/g, '_')), { key, type: r.type, lat: r.pos[0], lng: r.pos[1], at: fs.serverTimestamp() });
}
export function watchRemoved(cb) {
  if (!api) return () => {};
  const { db, fs } = api;
  return fs.onSnapshot(fs.collection(db, 'removed'), (snap) => cb(new Set(snap.docs.map((d) => d.data().key))), () => {});
}

// admin corrections for cameras (e.g. wrong speed limit): edits/{key} = { key, limit }
export function watchEdits(cb) {
  if (!api) return () => {};
  const { db, fs } = api;
  return fs.onSnapshot(fs.collection(db, 'edits'), (snap) => { const m = new Map(); snap.docs.forEach((d) => { const x = d.data(); if (x.key) m.set(x.key, x.limit || 0); }); cb(m); }, () => {});
}
export async function setCameraLimit(r, limit) {
  const { db, fs } = api;
  const key = hazardKey(r);
  await fs.setDoc(fs.doc(db, 'edits', key.replace(/[/.]/g, '_')), { key, limit: limit || 0, at: fs.serverTimestamp() });
}

// ---- user counter: one anonymous random id per phone, "seen" at most once a day (no name, no location) ----
export async function pingDevice(kind, version) {
  if (!api) return;
  try {
    let id = localStorage.getItem('kw-dev-id'), first = +localStorage.getItem('kw-dev-first') || 0;
    if (!id) { id = (crypto.randomUUID?.() || `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`).replace(/-/g, '').slice(0, 24); localStorage.setItem('kw-dev-id', id); }
    if (!first) { first = Date.now(); localStorage.setItem('kw-dev-first', String(first)); }
    const today = new Date().toDateString();
    if (localStorage.getItem('kw-dev-day') === today) return;
    const { db, fs } = api;
    await fs.setDoc(fs.doc(db, 'devices', id), { first, last: Date.now(), kind, v: String(version) });
    localStorage.setItem('kw-dev-day', today);
  } catch { /* offline or not allowed yet: try again next start */ }
}
export async function userStats() {
  try { return await userStatsCount(); } catch (e) {
    if (/permission/i.test(String(e?.code || e))) throw e;
    // the quick "count" query is not available here: read the list and count on the phone (fine for the admin)
    const { db, fs } = api;
    const snap = await fs.getDocs(fs.collection(db, 'devices'));
    const d = snap.docs.map((x) => x.data());
    const day = new Date(); day.setHours(0, 0, 0, 0);
    const since = (ms) => d.filter((x) => (x.last || 0) >= ms).length;
    return { all: d.length, today: since(day.getTime()), week: since(Date.now() - 7 * 864e5), month: since(Date.now() - 30 * 864e5),
      android: d.filter((x) => x.kind === 'android').length, iphone: d.filter((x) => x.kind === 'iphone').length, web: d.filter((x) => x.kind === 'web').length,
      newWeek: d.filter((x) => (x.first || 0) >= Date.now() - 7 * 864e5).length };
  }
}
async function userStatsCount() {
  const { db, fs } = api;
  const col = fs.collection(db, 'devices');
  const n = async (...w) => (await fs.getCountFromServer(w.length ? fs.query(col, ...w) : col)).data().count;
  const day = new Date(); day.setHours(0, 0, 0, 0);
  const [all, today, week, month, android, iphone, web, newWeek] = await Promise.all([
    n(), n(fs.where('last', '>=', day.getTime())), n(fs.where('last', '>=', Date.now() - 7 * 864e5)), n(fs.where('last', '>=', Date.now() - 30 * 864e5)),
    n(fs.where('kind', '==', 'android')), n(fs.where('kind', '==', 'iphone')), n(fs.where('kind', '==', 'web')), n(fs.where('first', '>=', Date.now() - 7 * 864e5)),
  ]);
  return { all, today, week, month, android, iphone, web, newWeek };
}
