// Sorani voice guidance built from short recorded clips.
// Order of preference for every phrase:
//   1. a clip recorded inside the app on this phone (IndexedDB)
//   2. an audio file shipped with the app: public/voice/<key>.mp3 (or .m4a / .webm / .ogg / .wav)
//   3. the phone's text-to-speech reading the Sorani text (last resort)

export const PHRASES = [
  { group: 'دووری', items: [
    ['in_50', 'پاش ٥٠ مەتر'], ['in_100', 'پاش ١٠٠ مەتر'], ['in_150', 'پاش ١٥٠ مەتر'], ['in_200', 'پاش ٢٠٠ مەتر'], ['in_300', 'پاش ٣٠٠ مەتر'],
    ['in_400', 'پاش ٤٠٠ مەتر'], ['in_500', 'پاش ٥٠٠ مەتر'], ['in_800', 'پاش ٨٠٠ مەتر'], ['in_1km', 'پاش یەک کیلۆمەتر'],
    ['in_2km', 'پاش دوو کیلۆمەتر'], ['then', 'پاشان'],
  ] },
  { group: 'پێچ', items: [
    ['left', 'پێچ بکەرەوە بۆ چەپ'], ['right', 'پێچ بکەرەوە بۆ ڕاست'], ['slight_left', 'کەمێک بڕۆ بۆ چەپ'], ['slight_right', 'کەمێک بڕۆ بۆ ڕاست'],
    ['sharp_left', 'بە توندی پێچ بکەرەوە بۆ چەپ'], ['sharp_right', 'بە توندی پێچ بکەرەوە بۆ ڕاست'], ['straight', 'ڕاستەوخۆ بڕۆ'],
    ['uturn', 'بگەڕێوە دواوە'], ['keep_left', 'لای چەپ بگرە'], ['keep_right', 'لای ڕاست بگرە'],
    ['merge', 'تێکەڵی ڕێگاکە ببە'], ['ramp_on', 'بچۆ سەر ڕێگای خێرا'], ['ramp_off', 'لە ڕێگا سەرەکییەکە دەربچۆ'],
  ] },
  { group: 'فلکە', items: [
    ['roundabout', 'بچۆ ناو فلکەکە'], ['roundabout_1', 'لە فلکەکە دەرچەی یەکەم بگرە'], ['roundabout_2', 'لە فلکەکە دەرچەی دووەم بگرە'],
    ['roundabout_3', 'لە فلکەکە دەرچەی سێیەم بگرە'], ['roundabout_4', 'لە فلکەکە دەرچەی چوارەم بگرە'], ['roundabout_5', 'لە فلکەکە دەرچەی پێنجەم بگرە'],
  ] },
  { group: 'گەشت', items: [
    ['start', 'با بڕۆین'], ['depart', 'دەست بە ڕۆیشتن بکە'], ['arrive', 'گەیشتیتە شوێنی مەبەست'], ['arrive_soon', 'نزیک بوویتەوە لە شوێنی مەبەست'],
    ['rerouting', 'ڕێگاکە نوێ دەکرێتەوە'], ['gps_lost', 'پەیوەندی GPS پچڕا'],
  ] },
  { group: 'ئاگادارکردنەوە', items: [
    ['alert_police', 'ئاگاداربە، پۆلیس لە پێشەوەیە'], ['alert_crash', 'ئاگاداربە، ڕووداو لە پێشەوەیە'], ['alert_hazard', 'ئاگاداربە، مەترسی لەسەر ڕێگا'],
    ['alert_traffic', 'قەرەباڵغی لە پێشەوەیە'], ['alert_closure', 'ڕێگا داخراوە لە پێشەوە'], ['alert_camera', 'کامێرای خێرایی لە پێشەوەیە'], ['alert_bump', 'ئاگاداربە، تاسە لە پێشەوەیە'], ['alert_checkpoint', 'ئاگاداربە، خاڵی پشکنین لە پێشەوەیە'],
    ['speeding', 'خێراییت زۆرە، هێواشتر بڕۆ'],
  ] },
  // v58: said once when the road's speed limit changes
  { group: 'سنووری خێرایی', items: [
    ['limit_20', 'سنووری خێرایی ٢٠'], ['limit_30', 'سنووری خێرایی ٣٠'], ['limit_40', 'سنووری خێرایی ٤٠'], ['limit_50', 'سنووری خێرایی ٥٠'], ['limit_60', 'سنووری خێرایی ٦٠'], ['limit_70', 'سنووری خێرایی ٧٠'], ['limit_80', 'سنووری خێرایی ٨٠'], ['limit_90', 'سنووری خێرایی ٩٠'], ['limit_100', 'سنووری خێرایی ١٠٠'], ['limit_110', 'سنووری خێرایی ١١٠'], ['limit_120', 'سنووری خێرایی ١٢٠'],
  ] },
  // v82: the «نابینا» (blind) walking mode: where the path is on the clock face, and its own prompts
  { group: 'نابینا', items: [
    ['clock_12', 'ڕێگاکە ڕاست لە پێشتەوەیە'], ['clock_1', 'ڕێگاکە لە کاتژمێر یەکدایە، زۆر کەم بەرەو ڕاست بسووڕێوە'],
    ['clock_2', 'ڕێگاکە لە کاتژمێر دوودایە، کەمێک بەرەو ڕاست بسووڕێوە'], ['clock_3', 'ڕێگاکە لە کاتژمێر سێدایە، بەرەو ڕاست بسووڕێوە'],
    ['clock_4', 'ڕێگاکە لە کاتژمێر چواردایە، زۆر بەرەو ڕاست بسووڕێوە'], ['clock_5', 'ڕێگاکە لە کاتژمێر پێنجدایە، زۆر بەرەو ڕاست بسووڕێوە'],
    ['clock_6', 'ڕێگاکە لە دواتەوەیە، بسووڕێوە بۆ دواوە'], ['clock_7', 'ڕێگاکە لە کاتژمێر حەوتدایە، زۆر بەرەو چەپ بسووڕێوە'],
    ['clock_8', 'ڕێگاکە لە کاتژمێر هەشتدایە، زۆر بەرەو چەپ بسووڕێوە'], ['clock_9', 'ڕێگاکە لە کاتژمێر نۆدایە، بەرەو چەپ بسووڕێوە'],
    ['clock_10', 'ڕێگاکە لە کاتژمێر دەدایە، کەمێک بەرەو چەپ بسووڕێوە'], ['clock_11', 'ڕێگاکە لە کاتژمێر یازدەدایە، زۆر کەم بەرەو چەپ بسووڕێوە'],
    ['b_start', 'ڕێنیشاندان بە پێ دەستی پێکرد'], ['hold_phone', 'مۆبایلەکە بەرەو پێشەوە بگرە'],
    ['on_path', 'لەسەر ڕێگای ڕاستیت'], ['off_path', 'ئاگاداربە، لە ڕێگاکە لاتداوە'], ['back_on_path', 'گەڕایتەوە سەر ڕێگاکە'],
    ['junction', 'ئاگاداربە، یەکتربڕینی ڕێگا لە پێشەوەیە'], ['b_near', 'نزیک بوویتەوە، چەند هەنگاوێکی کەم ماوە'],
    ['b_arrive', 'گەیشتیت، شوێنی مەبەست لێرەیە'], ['no_compass', 'قیبلەنوما ئامادە نییە، چەند هەنگاوێک بڕۆ تا ئاڕاستەکەت بزانم'],
    ['where_wait', 'چاوەڕێ بکە، شوێنەکەت دەدۆزمەوە'], ['stop_confirm', 'بۆ وەستاندنی ڕێنیشاندان، دووبارە دەستی لێ بدە'],
    // v89
    ['b_crossing', 'ئاگاداربە، پەڕینەوەی پیادە لە پێشەوەیە'], ['b_signals', 'ئاگاداربە، گڵۆپی هاتوچۆ لە پێشەوەیە'],
    ['gps_weak', 'GPS لاوازە، ئاگاداری لادان لە ڕێگا دەوەستێت تا GPS باش دەبێتەوە'], ['wait_gps', 'چاوەڕێی GPS بە'],
    ['no_trip', 'هێشتا ڕێنیشاندان دەستی پێنەکردووە'],
    ['pick_hint', 'بۆ هەڵبژاردن، دوگمەی گەڕانی دەنگی دابگرە و بڵێ یەکەم، دووەم یان سێیەم'],
    ['pick_again', 'تێنەگەیشتم، بڵێ یەکەم، دووەم یان سێیەم'],
    ['vol_help', 'بۆ زانینی شوێنەکەت دوو جار دوگمەی کەمکردنەوەی دەنگ دابگرە، بۆ دووبارەکردنەوەی ڕێنمایی دوو جار دوگمەی زیادکردنی دەنگ'],
  ] },
];
export const TEXT = Object.fromEntries(PHRASES.flatMap((g) => g.items));
// v82: 'txt:…' is a sentence made on the spot (a street name, a place): never recorded, read by the phone's voice
export const phrase = (k) => (typeof k === 'string' && k.startsWith('txt:') ? k.slice(4) : TEXT[k]);
const EXTS = ['mp3', 'm4a', 'aac', 'webm', 'ogg', 'opus', 'wav'];

/* ---------- which clips does a maneuver need ---------- */
export function maneuverKeys(step) {
  const m = step?.maneuver || {};
  const mod = m.modifier || '';
  const side = /left/.test(mod) ? 'left' : /right/.test(mod) ? 'right' : '';
  const turn = { left: 'left', right: 'right', 'slight left': 'slight_left', 'slight right': 'slight_right', 'sharp left': 'sharp_left', 'sharp right': 'sharp_right', straight: 'straight', uturn: 'uturn' }[mod] || 'straight';
  switch (m.type) {
    case 'arrive': return ['arrive'];
    case 'depart': return ['depart'];
    case 'roundabout': case 'rotary': case 'roundabout turn': return [m.exit >= 1 && m.exit <= 5 ? `roundabout_${m.exit}` : 'roundabout'];
    case 'fork': return [side === 'left' ? 'keep_left' : 'keep_right'];
    case 'merge': return ['merge'];
    // joining a highway: "keep right, go onto the highway"
    case 'on ramp': return side ? [`keep_${side}`, 'ramp_on'] : ['ramp_on'];
    // leaving the main road by a slip road / exit: a real turn is said as a turn, a gentle one as "keep right/left"
    case 'off ramp': return (mod === 'left' || mod === 'right' || /sharp/.test(mod)) ? [turn] : side ? [`keep_${side}`] : ['ramp_off'];
    // a continue/new-name step that survived cleaning has a real bend: say that bend, never "go straight"
    case 'continue': case 'new name': return [mod === 'uturn' ? 'uturn' : turn];
    default: return [turn];
  }
}

export function distanceKey(m) {
  const buckets = [[2000, 'in_2km'], [1000, 'in_1km'], [800, 'in_800'], [500, 'in_500'], [400, 'in_400'], [300, 'in_300'], [200, 'in_200'], [150, 'in_150'], [100, 'in_100'], [50, 'in_50']];
  let best = buckets[buckets.length - 1];
  for (const b of buckets) if (Math.abs(b[0] - m) < Math.abs(best[0] - m)) best = b;
  return best[1];
}

/* ---------- tiny IndexedDB store for in-app recordings ---------- */
const DB = 'kn-voice', STORE = 'clips';
function db() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, mode); const s = t.objectStore(STORE);
    const req = fn(s);
    t.oncomplete = () => res(req?.result);
    t.onerror = () => rej(t.error);
  });
}
export const saveClip = (key, blob) => tx('readwrite', (s) => s.put(blob, key)).then(() => { local.set(key, URL.createObjectURL(blob)); });
export const deleteClip = (key) => tx('readwrite', (s) => s.delete(key)).then(() => { local.delete(key); });
export const getClipBlob = (key) => tx('readonly', (s) => s.get(key));

/* ---------- loading ---------- */
const local = new Map();   // key -> objectURL (recorded on this phone)
const shipped = new Map(); // key -> /voice/file (part of the app)
let loaded = null;

export function loadVoice() {
  if (loaded) return loaded;
  loaded = (async () => {
    try {
      const d = await db();
      await new Promise((res) => {
        const t = d.transaction(STORE, 'readonly'); const s = t.objectStore(STORE);
        const cur = s.openCursor();
        cur.onsuccess = () => { const c = cur.result; if (!c) return res(); local.set(c.key, URL.createObjectURL(c.value)); c.continue(); };
        cur.onerror = () => res();
      });
    } catch { /* private mode etc. */ }
    try {
      const r = await fetch('/voice/list.json', { cache: 'no-cache' });
      if (r.ok) {
        const files = await r.json();
        for (const f of files) {
          const m = /^(.+)\.([a-z0-9]+)$/i.exec(f);
          if (m && EXTS.includes(m[2].toLowerCase()) && !shipped.has(m[1])) shipped.set(m[1], `/voice/${f}`);
        }
      }
    } catch { /* no shipped clips */ }
    keepForOffline();
  })();
  return loaded;
}

// v51: keep every shipped clip and chime on the phone, so guidance speaks without internet too.
// Only files that are not stored yet are fetched (the service worker stores what passes through it).
let kept = false;
async function keepForOffline() {
  if (kept || navigator.onLine === false || typeof caches === 'undefined') return;
  kept = true;
  try {
    const urls = [...shipped.values(), ...Object.values(CHIME_FILE)];
    const missing = [];
    for (const u of urls) { if (!(await caches.match(u))) missing.push(u); }
    for (let i = 0; i < missing.length; i += 4) {
      await Promise.all(missing.slice(i, i + 4).map((u) => fetch(u).then((r) => r.blob()).catch(() => {})));
    }
  } catch { kept = false; }
}

export function hasClip(key) { return local.has(key) || shipped.has(key); }
export function clipSource(key) { return local.has(key) ? 'local' : shipped.has(key) ? 'file' : null; }
export function voiceStats() {
  const all = Object.keys(TEXT);
  return { total: all.length, ready: all.filter((k) => clipSource(k)).length };
}

/* ---------- playback queue ---------- */
let queueToken = 0;
let curFin = null; // v74: ends the clip that is playing when the voice is stopped
const audio = typeof Audio !== 'undefined' ? new Audio() : null;

// resolves true when the clip played, false when the phone could not play it
function playUrl(url, token, maxMs = 12000) {
  return new Promise((res) => {
    if (!audio || token !== queueToken) return res(true);
    let done = false;
    let fin = (ok) => { if (!done) { done = true; if (curFin === fin) curFin = null; res(ok); } };
    audio.src = url;
    // a clip can hang (phone call, Bluetooth switch, app in background): never wait more than 12 s
    // v74: only pauses when this same clip is still the one playing (it used to cut off a later prompt)
    const guard = setTimeout(() => { try { if (token === queueToken && curFin === fin) audio.pause(); } catch { /* ignore */ } fin(true); }, maxMs); // v97: a long sentence made on the spot gives its own length (it was cut after 12 s)
    const fin0 = fin; fin = (ok) => { clearTimeout(guard); fin0(ok); };
    curFin = fin;
    audio.onended = () => fin(true);
    audio.onerror = () => fin(false);
    audio.play().catch((e) => fin(e?.name === 'NotAllowedError'));
  });
}

// v90: Kurdish text for an Arabic voice (ک ی ێ ە ۆ ڵ ڕ ڤ -> ك ي ي ه و ل ر ف)
const AR_MAP = { 'ک': 'ك', 'ی': 'ي', 'ێ': 'ي', 'ە': 'ه', 'ۆ': 'و', 'ڵ': 'ل', 'ڕ': 'ر', 'ڤ': 'ف' };
export const arText = (t) => String(t || '').replace(/[کیێەۆڵڕڤ]/g, (c) => AR_MAP[c]);
function tts(text, token) {
  return new Promise((res) => {
    if (token !== queueToken || !('speechSynthesis' in window)) return res();
    const u = new SpeechSynthesisUtterance(text);
    const voices = speechSynthesis.getVoices();
    // v90: Kurdish first, then Arabic (Iraq first), and Persian only when there is no Arabic voice (the user asked)
    const v = voices.find((x) => /^(ckb|ku)/i.test(x.lang)) || voices.find((x) => /^ar[-_]IQ/i.test(x.lang)) || voices.find((x) => /^ar/i.test(x.lang)) || voices.find((x) => /^fa/i.test(x.lang));
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'ar-IQ';
    if (!/^(ckb|ku|fa)/i.test(u.lang)) u.text = arText(text); // an Arabic voice skips the Kurdish-only letters: give it the nearest Arabic ones
    u.onend = res; u.onerror = res;
    speechSynthesis.speak(u);
    setTimeout(res, Math.min(30000, Math.max(8000, text.length * 110))); // v85: a long sentence is not cut by the next one
  });
}

// v94/v96: the Kurdish voice of the blind mode (kuvoice.js): main.jsx sets this while that mode is on. For a sentence
// with no recording it gives { texts, pcm: [Promise<Int16Array|null>] }: its pieces, asked for at once (from the phone's
// copy, this app's server, or the voice downloaded to the phone). Each piece is played as soon as it is there; the
// phone's own (Arabic) voice says the rest only when a piece does not come in time. Recorded clips always come first.
// patient: something the person asked for (search results, where am I) may wait up to 6 s for its first piece, with
// a soft tick while waiting; guidance waits at most 1.5 s.
let kurdish = null;
export function setKurdishVoice(fn) { kurdish = typeof fn === 'function' ? fn : null; }
const within = (p, ms) => Promise.race([p.catch(() => null), new Promise((r) => setTimeout(() => r(null), ms))]);
export function wavOf(parts, rate = 22050) {
  const gap = Math.round(rate * 0.12);
  const n = parts.reduce((a, v) => a + v.length, 0) + gap * Math.max(0, parts.length - 1);
  const pcm = new Int16Array(n);
  let o = 0;
  parts.forEach((v) => { pcm.set(v, o); o += v.length + gap; });
  const h = new DataView(new ArrayBuffer(44)), w = (p, t) => [...t].forEach((c, i) => h.setUint8(p + i, c.charCodeAt(0)));
  w(0, 'RIFF'); h.setUint32(4, 36 + pcm.byteLength, true); w(8, 'WAVEfmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true);
  h.setUint32(24, rate, true); h.setUint32(28, rate * 2, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true); w(36, 'data'); h.setUint32(40, pcm.byteLength, true);
  return new Blob([h, pcm], { type: 'audio/wav' });
}
function tick() { // a soft short tone: "wait, it is coming"
  try { const c = audioCtx(); if (!c) return; const o = c.createOscillator(), g = c.createGain(); o.frequency.value = 660; g.gain.setValueAtTime(0.0001, c.currentTime); g.gain.exponentialRampToValueAtTime(0.12, c.currentTime + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.12); o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + 0.14); } catch { /* no web audio */ }
}
async function sayText(text, token, patient) {
  const plan = kurdish && text ? await within(Promise.resolve(kurdish(text)), 300) : null;
  if (token !== queueToken) return;
  if (!plan) { await tts(text, token); return; }
  let i = 0;
  while (i < plan.pcm.length) {
    let first = within(plan.pcm[i], i === 0 ? (patient ? 6000 : 1500) : 6000);
    if (i === 0 && patient) { const quick = await within(plan.pcm[0], 700); if (!quick) tick(); }
    const v = await first;
    if (token !== queueToken) return;
    if (!v) break;
    const parts = [v];
    // the pieces after it that are already there go in the same sound (no gap of waiting between them)
    while (i + parts.length < plan.pcm.length) { const nx = await within(plan.pcm[i + parts.length], 0); if (!nx) break; parts.push(nx); }
    const u = URL.createObjectURL(wavOf(parts, plan.rate));
    const ms = parts.reduce((a, x) => a + x.length, 0) / (plan.rate || 22050) * 1000 + parts.length * 120;
    try { await playUrl(u, token, Math.max(12000, ms * 1.15 + 3000)); } finally { setTimeout(() => URL.revokeObjectURL(u), 1000); }
    if (token !== queueToken) return;
    i += parts.length;
  }
  if (i < plan.texts.length) await tts(plan.texts.slice(i).join('، '), token); // last resort: the phone's own voice
}

let chain = Promise.resolve();
let generation = 0;

export function stopVoice() {
  queueToken++; generation++;
  chain = Promise.resolve();
  try { audio?.pause(); } catch { /* ignore */ }
  if (curFin) { const f = curFin; curFin = null; f(true); }
  try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
}

async function playKeys(keys, useTts, patient = false) {
  await loadVoice();
  const token = queueToken;
  // never mix languages: if any part of the sentence is recorded in Kurdish, play only the recorded parts
  const DIST = /^(in_|then$)/;
  const action = keys.find((k) => !DIST.test(k));
  const actionMissing = action && !hasClip(action);
  if (actionMissing && useTts) { await sayText(keys.map(phrase).filter(Boolean).join('، '), token, patient); return; }
  if (keys.some((k) => hasClip(k))) {
    for (const k of keys) {
      const url = local.get(k) || shipped.get(k);
      if (url) { const ok = await playUrl(url, token); if (!ok && useTts && phrase(k)) await sayText(phrase(k), token, patient); }
      if (token !== queueToken) return;
    }
    return;
  }
  const missing = [];
  for (const k of keys) {
    const url = local.get(k) || shipped.get(k);
    if (url) {
      if (missing.length && useTts) await sayText(missing.splice(0).join('، '), token, patient);
      await playUrl(url, token);
    } else if (phrase(k)) missing.push(phrase(k));
    if (token !== queueToken) return;
  }
  if (missing.length && useTts) await sayText(missing.join('، '), token, patient);
}

// say(['in_300','right']) — plays clips one after another.
// Prompts wait for the one that is already playing (nothing gets cut off),
// unless { interrupt: true } is passed. { chime: 'camera' | 'bump' } plays a bell first.
/* ---------- Android app: where the voice goes (car on radio = send it as a phone call) ---------- */
// v60: route 'nav' = Android's navigation sound (music/radio on Bluetooth only gets quieter, it is not cut
// and the car does not show a phone call). 'auto' = the old way (Bluetooth -> phone call).
// v74: 'smart' (new default) = with Bluetooth, navigation sound while music plays from the phone (the car is on
// Bluetooth) and a phone call when nothing plays (the car may be on the radio, which ignores Bluetooth music);
// 'call' = always a phone call with Bluetooth (same as the old 'auto'); 'phone' = the phone's own loudspeaker.
// A car stereo on the radio (FM) does not play Bluetooth music, so 'nav' alone was silent there.
let route = 'media', knAudio = null;
export function setVoiceRoute(r, plugin) {
  route = r || 'media'; knAudio = plugin || null;
  if (knAudio) knInfo().catch(() => {}); // know early whether the installed app decides 'smart' itself
}
// what the page asks the Android player for: the app 1.13+ (info.smart) decides at the moment of speaking
function toNative(r, info) {
  const bt = !!info.bluetooth, smart = !!info.smart;
  if (r === 'nav') return 'media';
  if (r === 'phone') return smart ? 'phoneauto' : bt ? 'phone' : 'media';
  // v79: a car or adapter without hands-free (music only) keeps the voice as music, not on the phone's speaker
  if (r === 'smart') return smart ? 'smart' : bt && info.sco !== false ? 'call' : 'media';
  if (r === 'call' || r === 'auto') return smart ? 'auto' : bt ? 'call' : 'media';
  return 'media';
}
// v74: the same for the plan KnNav speaks with the screen locked (it decides at the moment of speaking)
export function nativeVoice() {
  const smart = !!(nativeInfo && nativeInfo.smart);
  if (route === 'nav') return 'media';
  if (route === 'phone') return smart ? 'phoneauto' : 'phone';
  if (route === 'smart') return smart ? 'smart' : 'auto';
  return 'auto';
}
// v74: the last answer of the app about the sound (Bluetooth connected, the car's name), for the test button
export async function voiceDevice(fresh = false) {
  if (!knAudio) return null;
  if (fresh) nativeInfo = null;
  return knInfo();
}
// v60: "bell only": every prompt becomes just its bell, no words
let chimeOnly = false;
export function setChimeOnly(on) { chimeOnly = !!on; }
export const chimeOnlyNow = () => chimeOnly;
// v63: "speech and bell": every spoken prompt starts with its bell
let chimeAlways = false;
export function setChimeAlways(on) { chimeAlways = !!on; }
const CHIME_FILE = { camera: '/sounds/chime-camera.wav', bump: '/sounds/chime-bump.wav', default: '/sounds/chime-default.wav' };
function nativeUrls(keys, bell) {
  if (navigator.onLine === false) return null; // v51: the old app's player downloads each clip
  const out = [];
  if (bell) out.push(new URL(CHIME_FILE[bell] || CHIME_FILE.default, location.origin).href);
  for (const k of keys) {
    if (local.has(k)) return null; // the user's own recording lives only in the browser: play it the normal way
    const u = shipped.get(k);
    if (!u) return null;
    out.push(new URL(u, location.origin).href);
  }
  return out;
}

// v46: the new Android app (build 6+) plays everything itself: shipped clips, clips recorded in the app
// and, for anything not recorded, Android's own text-to-speech. This keeps working with the screen off
// and lowers music while it speaks, also when no Bluetooth is connected.
let nativeInfo = null; // last answer of KnAudio.info(), refreshed now and then
// v77: an app that does not choose by itself (1.13) needs a fresh answer about Bluetooth (the car often connects
// after the app opens): 2 s then, 15 s otherwise
async function knInfo() {
  const maxAge = nativeInfo && nativeInfo.smart ? 15000 : 2000;
  if (nativeInfo && Date.now() - nativeInfo.at < maxAge) return nativeInfo;
  try { const i = await Promise.resolve(knAudio.info()); nativeInfo = { ...(i || {}), at: Date.now() }; } catch { nativeInfo = { at: Date.now() }; }
  return nativeInfo;
}
const blobB64 = (blob) => new Promise((res) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(',')[1] || '');
  r.onerror = () => res('');
  r.readAsDataURL(blob);
});
// v51: the Android player cannot reach the internet-less copy kept by the app, so the clip is handed over
// as data (read through the service worker, which answers from the phone). Falls back to the address.
// v77: each shipped clip is read once (from the phone's saved copy first), not downloaded again for every prompt
const itemCache = new Map();
async function fileItem(u) {
  if (itemCache.has(u)) return itemCache.get(u);
  try {
    const r = (typeof caches !== 'undefined' && await caches.match(u).catch(() => null)) || await fetch(u);
    if (r.ok) {
      const blob = await r.blob();
      const b64 = await blobB64(blob);
      const ext = (/\.([a-z0-9]+)$/i.exec(u)?.[1] || 'mp3').toLowerCase();
      if (b64) { const it = { b64, ext }; itemCache.set(u, it); return it; }
    }
  } catch { /* use the address */ }
  return { url: new URL(u, location.origin).href };
}
async function nativeItems(keys, bell, useTts, ttsOk, patient = false) {
  await loadVoice();
  const items = [];
  if (bell) items.push(await fileItem(CHIME_FILE[bell] || CHIME_FILE.default));
  const DIST = /^(in_|then$)/;
  const action = keys.find((k) => !DIST.test(k));
  // same rule as the web player: never mix a recorded Kurdish part with a machine-read part
  if (action && !hasClip(action)) {
    const text = keys.map(phrase).filter(Boolean).join('، ');
    // v94: the blind mode's Kurdish voice, when this sentence is ready, goes the same way (car / Bluetooth / loudspeaker)
    // (the Android player takes the whole sentence at once: all its pieces are waited for, then sent as one sound)
    const plan = kurdish && useTts ? await within(Promise.resolve(kurdish(text)), 300) : null;
    if (plan) {
      const until = Date.now() + (patient ? 6000 : 1500);
      const parts = [];
      for (const p of plan.pcm) { const v = await within(p, Math.max(0, until - Date.now())); if (!v) break; parts.push(v); }
      if (parts.length === plan.pcm.length) {
        // v97: in sounds of at most about 10 s each: the Android player gives every sound 15 s, and a long sentence
        // (three search results with their distances) sent as one sound lost its end
        const groups = [];
        let len = 0;
        for (const v of parts) {
          const s = v.length / (plan.rate || 22050);
          if (!groups.length || len + s > 10) { groups.push([]); len = 0; }
          groups[groups.length - 1].push(v); len += s + 0.12;
        }
        const wavs = await Promise.all(groups.map((g) => blobB64(wavOf(g, plan.rate))));
        if (wavs.every(Boolean)) { wavs.forEach((b64) => items.push({ b64, ext: 'wav' })); return items; }
      }
    }
    if (!useTts || !ttsOk) return items.length ? items : null;
    items.push({ text });
    return items;
  }
  for (const k of keys) {
    if (local.has(k)) {
      const blob = await getClipBlob(k).catch(() => null);
      if (blob) { items.push({ b64: await blobB64(blob), ext: /mp4|m4a|aac/.test(blob.type) ? 'm4a' : /ogg/.test(blob.type) ? 'ogg' : /wav/.test(blob.type) ? 'wav' : 'webm' }); continue; }
    }
    const u = shipped.get(k);
    if (u) items.push(await fileItem(u));
  }
  return items.length ? items : null;
}
// v54: the Android side of the app (KnNav) speaks the trip itself while the screen is locked.
// nativeShape: what one prompt becomes there — the recorded clips by name, or Android's own voice for
// the words when the action is not recorded (same rule as above: never half recorded, half machine).
export function nativeShape(keys) {
  const DIST = /^(in_|then$)/;
  const action = keys.find((k) => !DIST.test(k));
  if (action && !hasClip(action)) return { text: keys.map(phrase).filter(Boolean).join('، ') };
  return { keys: keys.filter(hasClip) };
}
// nativeClips: the sound files themselves, handed over once per route as data, so KnNav can play them
// without internet and without the page. Bells are named "chime:camera", "chime:bump", "chime:default".
export async function nativeClips(keys, withChimes = true) {
  await loadVoice();
  const clips = {};
  for (const k of new Set(keys)) {
    if (!hasClip(k)) continue;
    if (local.has(k)) {
      const blob = await getClipBlob(k).catch(() => null);
      if (blob) { clips[k] = { b64: await blobB64(blob), ext: /mp4|m4a|aac/.test(blob.type) ? 'm4a' : /ogg/.test(blob.type) ? 'ogg' : /wav/.test(blob.type) ? 'wav' : 'webm' }; continue; }
    }
    const u = shipped.get(k);
    if (u) clips[k] = await fileItem(u);
  }
  if (withChimes) for (const b of Object.keys(CHIME_FILE)) clips[`chime:${b}`] = await fileItem(CHIME_FILE[b]);
  return clips;
}
export const voiceRouteNow = () => route;

// { valid: () => bool } is checked right before the prompt plays: an alert that waited in the queue
// is dropped if it no longer applies (e.g. the car already passed the camera)
// v91: when the app last started to say something (a message shown on screen in the blind mode is also said, unless
// the app already said something about it)
let spokeAt = 0;
export const lastSpokeAt = () => spokeAt;
// v96: a tag (e.g. 'search') lets cancelSpeech(tag) stop that speech, playing or waiting, without touching the rest
const tagTok = {};
// v97: the speech now playing: { tag, native, route }. Its own object, so an older one that ends late (it was cut by a
// newer one) can't wipe out what is known about the newer one: cancelSpeech then did not find it
let cur = null;
export function cancelSpeech(tag) {
  tagTok[tag] = (tagTok[tag] || 0) + 1;
  if (!cur || cur.tag !== tag) return;
  queueToken++;
  try { audio?.pause(); } catch { /* ignore */ }
  if (curFin) { const f = curFin; curFin = null; f(true); }
  try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
  hushNative();
}
// the Android player ends what it plays when it is given something new: a moment of silence, sent the same way
function hushNative() {
  if (!cur?.native || !knAudio) return;
  try { Promise.resolve(knAudio.play({ items: [{ b64: SILENT_WAV, ext: 'wav' }], route: cur.route })).catch(() => {}); } catch { /* ignore */ }
}
/** v97: everything quiet now, also what the Android player is saying (before the microphone opens in the blind mode). */
export function hushVoice() { hushNative(); stopVoice(); }
const SILENT_WAV = 'UklGRiwAAABXQVZFZm10IBAAAAABAAEAIlYAAESsAAACABAAZGF0YQgAAAAAAAAAAAAAAA==';
export function say(keys, { useTts = true, interrupt = false, chime: bell = null, valid = null, force = false, patient = false, tag = null } = {}) {
  spokeAt = Date.now();
  const myTok = tag ? (tagTok[tag] || 0) : 0;
  const live = () => !tag || (tagTok[tag] || 0) === myTok;
  if (interrupt) stopVoice();
  const gen = generation;
  if (chimeOnly && !force) { keys = []; bell = bell || 'default'; useTts = false; }
  else if (chimeAlways && !force && keys && keys.length) bell = bell || 'default';
  const me = { tag, native: false, route: 'media' };
  const work = async () => {
    if (gen !== generation || !live()) return;
    if (valid && !valid()) return;
    cur = me;
    if (route !== 'media' && knAudio) {
      const info = await knInfo();
      if (info.items) {
        const r = toNative(route, info);
        const items = await nativeItems(keys, bell, useTts, !!info.tts, patient);
        if (gen !== generation || !live() || (valid && !valid())) return;
        if (items) { me.native = true; me.route = r; try { const res = await Promise.resolve(knAudio.play({ items, route: r })); return { route: r, ...(res || {}) }; } catch { /* fall back to the web player */ } finally { me.native = false; } }
      }
    }
    if (route !== 'media' && knAudio && !(nativeInfo && nativeInfo.items)) {
      // v45 'auto': Bluetooth connected (car on radio or music) -> sent as a call so it is always heard; no Bluetooth -> normal player on the phone
      let r = route === 'nav' ? 'media' : route === 'phone' ? 'phone' : 'auto';
      if (r === 'auto') { try { const i = await Promise.resolve(knAudio.info()); r = i && i.bluetooth === false ? 'media' : 'call'; } catch { r = 'call'; } }
      const urls = r !== 'media' ? nativeUrls(keys, bell) : null;
      if (urls) { try { await Promise.resolve(knAudio.play({ urls, route: r })); return { route: r }; } catch { /* fall back to the normal player */ } }
    }
    if (bell) await chime(bell);
    if (gen !== generation || !live()) return;
    await playKeys(keys, useTts, patient);
    return { route: 'web' };
  };
  // whatever happens inside, the queue moves on after 20 s, so one stuck prompt can't silence the rest of the trip
  // (v97: 45 s for something the person asked for: three search results with their distances take about 20 s to say)
  const job = () => Promise.race([work().catch(() => {}), new Promise((r) => setTimeout(r, patient ? 45000 : 20000))]).finally(() => { if (cur === me) cur = null; });
  chain = chain.then(job, job);
  return chain;
}

// unlock audio on iOS/Android: call from a tap
export function primeAudio() {
  try { audioCtx(); idleLater(); } catch { /* no web audio */ }
  if (!audio) return;
  audio.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';
  audio.play().catch(() => {});
}

/* ---------- chime (generated, no file needed) ---------- */
let ctx = null;
function audioCtx() {
  if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (C) ctx = new C(); }
  clearTimeout(idleTimer);
  if (ctx?.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}
// v74: in the Android app, a running sound engine counts as "music playing" for Android, and the 'smart'
// choice would then think the car is on Bluetooth music. So it is put to sleep when it has nothing to play.
let idleTimer = null;
function idleLater() {
  if (!knAudio) return; // the website keeps it awake (some phones need a tap to wake it again)
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => { try { if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {}); } catch { /* ignore */ } }, 1500);
}
// Loud, distinctive alert sounds (generated, no file). They go through a compressor so they are
// as loud as the phone allows without crackling, and use 2–3 kHz tones that cut through engine/road noise.
//   camera: two bursts of three sharp high beeps  (bip-bip-bip … bip-bip-BEEP)
//   bump:   two deep "dong" knocks
//   other:  rising two-tone
let master = null;
function out(c) {
  if (master) return master;
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -12; comp.knee.value = 6; comp.ratio.value = 12; comp.attack.value = 0.002; comp.release.value = 0.15;
  const g = c.createGain(); g.gain.value = 1.6;
  g.connect(comp).connect(c.destination);
  master = g;
  return master;
}
function tone(c, t, f, dur, type, vol) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.setValueAtTime(vol, t + dur * 0.7);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out(c));
  o.start(t); o.stop(t + dur + 0.02);
}
export async function chime(kind = 'default') {
  const c = audioCtx(); if (!c) return;
  if (c.state === 'suspended') { try { await Promise.race([c.resume(), new Promise((r) => setTimeout(r, 400))]); } catch { /* ignore */ } }
  const t0 = c.currentTime + 0.03;
  let end = 0;
  if (kind === 'camera') {
    [0, 0.55].forEach((b, i) => {
      [0, 0.13, 0.26].forEach((s, j) => {
        const last = i === 1 && j === 2;
        tone(c, t0 + b + s, last ? 2600 : 2000, last ? 0.22 : 0.09, 'square', 0.5);
        tone(c, t0 + b + s, last ? 1300 : 1000, last ? 0.22 : 0.09, 'triangle', 0.4);
      });
    });
    end = 0.55 + 0.26 + 0.25;
  } else if (kind === 'bump') {
    [0, 0.42].forEach((s) => { tone(c, t0 + s, 740, 0.35, 'triangle', 0.9); tone(c, t0 + s, 1480, 0.18, 'sine', 0.35); });
    end = 0.42 + 0.38;
  } else {
    tone(c, t0, 1046, 0.18, 'triangle', 0.8); tone(c, t0 + 0.2, 1568, 0.28, 'triangle', 0.8);
    end = 0.5;
  }
  await new Promise((r) => setTimeout(r, end * 1000 + 120));
  idleLater();
}
export function unlockChime() { audioCtx(); idleLater(); }
// coming back to the app (after a call, another app, screen off): wake the sound up again
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !knAudio) { try { if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); } catch { /* ignore */ } }
  });
}
