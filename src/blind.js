// v82: «نابینا» (blind) walking mode — the phone's compass, the clock face and vibration patterns.
// Everything here is used only while that mode is chosen; car and normal walking never call it.

/* ---------- compass ---------- */
// The direction the phone points, in degrees from north (0..360), or null when the phone has no compass
// (or it has not answered yet). Phone flat: the top edge. Phone held upright: the back of the phone.
let facing = null, facingAt = 0, listening = false, absolute = false;
const RAD = Math.PI / 180;
const screenAngle = () => ((typeof screen !== 'undefined' && screen.orientation && Number.isFinite(screen.orientation.angle)) ? screen.orientation.angle : (Number.isFinite(window.orientation) ? window.orientation : 0));
function headingFrom(alpha, beta, gamma) {
  if (alpha == null) return null;
  const b = beta || 0, g = gamma || 0;
  let h;
  if (Math.abs(b) < 35 && Math.abs(g) < 35) h = 360 - alpha + screenAngle(); // lying (almost) flat: where the top of the screen points
  else { // held up: where the back of the phone points (W3C DeviceOrientation, worked example)
    const cY = Math.cos(g * RAD), cZ = Math.cos(alpha * RAD);
    const sX = Math.sin(b * RAD), sY = Math.sin(g * RAD), sZ = Math.sin(alpha * RAD);
    const vx = -cZ * sY - sZ * sX * cY, vy = -sZ * sY + cZ * sX * cY;
    h = Math.atan2(vx, vy) / RAD;
  }
  return (((h % 360) + 360) % 360);
}
function onAbs(e) { const h = headingFrom(e.alpha, e.beta, e.gamma); if (h != null) { absolute = true; facing = h; facingAt = Date.now(); } }
function onRel(e) {
  if (typeof e.webkitCompassHeading === 'number' && e.webkitCompassHeading >= 0) { // iPhone
    facing = (e.webkitCompassHeading + screenAngle() + 360) % 360; facingAt = Date.now(); return;
  }
  if (absolute || !e.absolute) return; // a relative angle is not a compass
  onAbs(e);
}
/** Starts the compass. On iPhone this must be called from a tap (it asks for permission once). */
export async function startCompass() {
  if (listening || typeof window === 'undefined') return listening;
  try {
    const D = window.DeviceOrientationEvent;
    if (D && typeof D.requestPermission === 'function') { const r = await D.requestPermission(); if (r !== 'granted') return false; }
  } catch { return false; }
  if ('ondeviceorientationabsolute' in window) window.addEventListener('deviceorientationabsolute', onAbs);
  window.addEventListener('deviceorientation', onRel);
  listening = true;
  return true;
}
export function stopCompass() {
  if (!listening) return;
  window.removeEventListener('deviceorientationabsolute', onAbs);
  window.removeEventListener('deviceorientation', onRel);
  listening = false; facing = null;
}
/** The compass reading if it is fresh (the last 2 s), else null. */
export const compassNow = () => (facing != null && Date.now() - facingAt < 2000 ? facing : null);
/** Waits up to `ms` for a first compass reading. */
export async function compassSoon(ms = 900) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const c = compassNow(); if (c != null) return c; await new Promise((r) => setTimeout(r, 100)); }
  return compassNow();
}

/* ---------- the clock face ---------- */
/** 1..12: where `target` (a bearing) lies for someone facing `face`. 12 = straight ahead, 3 = right. */
export function clockOf(target, face) {
  const rel = (((target - face) % 360) + 360) % 360;
  const h = Math.round(rel / 30) % 12;
  return h === 0 ? 12 : h;
}
export const clockKey = (n) => `clock_${n}`;
const NUM = ['', 'یەک', 'دوو', 'سێ', 'چوار', 'پێنج', 'شەش', 'حەوت', 'هەشت', 'نۆ', 'دە', 'یازدە', 'دوازدە'];
export const clockWord = (n) => `کاتژمێر ${NUM[n] || n}`;

/* ---------- vibration ---------- */
// Each one is different to feel, so it is understood without hearing (numbers: vibrate, pause, vibrate … in ms).
export const VIB = {
  left: [120, 120, 120, 120, 120],   // three short
  right: [450],                      // one long
  uturn: [450, 150, 450],            // two long
  straight: [60],                    // one tick
  ok: [40, 120, 40],                 // two ticks: "you are on the right path"
  off: [800, 200, 800],              // two very long: off the path
  junction: [70, 70, 70, 70, 70, 70, 70], // four quick
  near: [150, 100, 150],             // almost there
  arrive: [150, 100, 150, 100, 700], // two short, one long
  hazard: [300, 100, 300, 100, 300],
};
export const VIB_HELP = [
  ['سێ لەرینەوەی کورت', 'پێچ بۆ چەپ'],
  ['یەک لەرینەوەی درێژ', 'پێچ بۆ ڕاست'],
  ['دوو لەرینەوەی درێژ', 'بگەڕێوە دواوە'],
  ['دوو لەرینەوەی زۆر درێژ', 'لە ڕێگاکە لاتداوە'],
  ['دوو لەرینەوەی زۆر بچووک', 'لەسەر ڕێگای ڕاستیت'],
  ['چوار لەرینەوەی خێرا', 'یەکتربڕینی ڕێگا لە پێشەوەیە'],
  ['دوو کورت و یەک درێژ', 'گەیشتیت'],
];
/** Which vibration goes with a spoken prompt (its first word that is not a distance). */
export function vibFor(keys) {
  const k = (keys || []).find((x) => !/^(in_|then$)/.test(x)) || '';
  if (/left/.test(k)) return VIB.left;
  if (/right/.test(k)) return VIB.right;
  if (k === 'uturn' || k === 'clock_6') return VIB.uturn;
  if (k === 'on_path' || k === 'back_on_path') return VIB.ok;
  if (k === 'off_path' || k === 'rerouting') return VIB.off;
  if (k === 'junction' || k === 'b_crossing') return VIB.junction;
  if (k === 'b_signals') return VIB.hazard; // v89: traffic lights: the stronger warning
  if (k === 'b_near' || k === 'arrive_soon') return VIB.near;
  if (k === 'b_arrive' || k === 'arrive') return VIB.arrive;
  if (/^alert_/.test(k)) return VIB.hazard;
  if (/^clock_/.test(k)) { const n = +k.slice(6); return n === 12 ? VIB.straight : n < 6 ? VIB.right : VIB.left; }
  if (k === 'straight' || /^roundabout/.test(k)) return VIB.straight;
  return null;
}
// v84: inside the Android app (1.17+) the vibration goes through Android itself (KnNav.vibrate), as the app's
// web view can say "done" and still not vibrate. In a browser it is navigator.vibrate.
let nativeVib = null;
export function setNativeVibrate(fn) { nativeVib = typeof fn === 'function' ? fn : null; }
const webVib = () => typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
// A new vibration cuts off the one still running, so they wait for each other (with a short gap between them).
let busyUntil = 0;
export function buzz(pattern) {
  if (!pattern || !pattern.length || (!nativeVib && !webVib())) return false;
  const now = Date.now();
  const len = pattern.reduce((a, b) => a + b, 0);
  const at = Math.max(now, busyUntil);
  if (at - now > 6000) return; // far behind: drop it rather than vibrate for something long gone
  busyUntil = at + len + 300;
  const go = () => { try { if (nativeVib) { nativeVib(pattern); return true; } return navigator.vibrate(pattern) !== false; } catch { return false; } };
  if (at <= now) return go(); // v83: false when the phone refused it
  setTimeout(go, at - now);
  return true;
}
export const canVibrate = () => !!nativeVib || webVib();
// v90: the vibration test starts fresh, so its first pulse runs inside the tap itself (some browsers want that)
export function resetBuzz() { busyUntil = 0; }
export const isIOS = () => typeof navigator !== 'undefined' && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

/* ---------- crossings on a walking route ---------- */
// The places on the route where another road or path meets it (from the router's intersections),
// as metres along the route. Turns already have their own prompt, so a crossing within 20 m of a turn,
// near the start or the end, or within 40 m of the one before is left out.
export function routeJunctions(rawSteps, snapAlong, turnAlongs, total) {
  const out = [];
  for (const s of rawSteps || []) {
    for (const x of s.intersections || []) {
      if (!Array.isArray(x.location) || !Array.isArray(x.bearings) || x.bearings.length < 3) continue;
      const a = snapAlong([x.location[1], x.location[0]]);
      if (a == null || a < 20 || a > total - 25) continue;
      if (turnAlongs.some((t) => Math.abs(t - a) < 20)) continue;
      out.push(Math.round(a));
    }
  }
  out.sort((p, q) => p - q);
  const kept = [];
  for (const a of out) if (!kept.length || a - kept[kept.length - 1] >= 40) kept.push(a);
  return kept;
}

/* ---------- v91: short tones for the voice search (start: high, end: low) ---------- */
let toneCtx = null;
export function tone(freq = 880, ms = 140) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    toneCtx = toneCtx || new AC();
    if (toneCtx.state === 'suspended') toneCtx.resume().catch(() => {});
    const o = toneCtx.createOscillator(), g = toneCtx.createGain();
    o.frequency.value = freq; o.type = 'sine';
    const t = toneCtx.currentTime;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
    o.connect(g); g.connect(toneCtx.destination); o.start(t); o.stop(t + ms / 1000 + 0.02);
  } catch { /* no sound */ }
}
// v91: stops a recording by itself once the person has spoken and then been quiet for a moment (so a blind person
// does not have to find the button again). Returns a function that stops the watching.
export function watchSilence(stream, onDone, { quietMs = 1300, noSpeechMs = 6000 } = {}) {
  let ctx, src, an, id, stopped = false;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return () => {};
    ctx = new AC(); src = ctx.createMediaStreamSource(stream); an = ctx.createAnalyser(); an.fftSize = 1024; src.connect(an);
  } catch { return () => {}; }
  const buf = new Float32Array(an.fftSize);
  const t0 = Date.now(); let floor = 0, n = 0, spoke = 0, quietSince = 0;
  const stop = () => { if (stopped) return; stopped = true; clearInterval(id); try { src.disconnect(); ctx.close(); } catch { /* ignore */ } };
  id = setInterval(() => {
    an.getFloatTimeDomainData(buf);
    let sum = 0; for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    const rms = Math.sqrt(sum / buf.length), now = Date.now();
    if (now - t0 < 350) { floor += rms; n++; return; } // the room's own noise first
    const thr = Math.max(0.015, (n ? floor / n : 0) * 2.5);
    if (rms > thr) { spoke = spoke || now; quietSince = 0; }
    else if (spoke && now - spoke > 300) { quietSince = quietSince || now; if (now - quietSince > quietMs) { stop(); onDone(); } }
    if (!spoke && now - t0 > noSpeechMs) { stop(); onDone(); }
  }, 100);
  return stop;
}
