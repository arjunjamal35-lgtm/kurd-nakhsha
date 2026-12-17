/*! Kurd Nakhsha — © Barzan Jamal. All rights reserved. */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Search, X, Menu, Volume2, VolumeX, LocateFixed, Navigation, House, Briefcase, Clock, MapPin, Flag,
  ArrowUp, CornerUpLeft, CornerUpRight, ArrowUpLeft, ArrowUpRight, Undo2, RotateCw, Car, Moon, Sun,
  Route, AlertTriangle, LoaderCircle, ThumbsUp, Play, Siren, Ban, Camera, CarFront, Trash2, ChevronLeft,
  Crosshair, Share2, Mic, Footprints, AudioLines, Waves, Download, Check, RefreshCw, MessageCircle, Phone, Layers,
} from 'lucide-react';
import { haversine, bearing, cumulative, snapToLine, pointAlong, fmtDist, fmtDuration, fmtClock } from './geo.js';
import { instruction, iconKey, streetName } from './maneuver.js';
import { createMap } from './map.js';
import { VEHICLES, vehicleSvg } from './vehicles.js';
import { initShared, watchReports, addReport, voteReport, onAdmin, adminSignIn, adminSignOut, adminEmail, deleteReport, removeHazard, watchRemoved, hazardKey, watchEdits, setCameraLimit, pingDevice, userStats } from './shared.js';
import { say, stopVoice, loadVoice, primeAudio, maneuverKeys, voiceStats, hasClip, setVoiceRoute } from './voice.js';

const DEV_NAME = 'بەرزان جمال';
const SHOWN_VERSION = '1.3'; // the number people see under WhatsApp (v.1)
// inside the Android app (Capacitor) GPS runs in a foreground service: it keeps going with the screen locked
const NATIVE = typeof window !== 'undefined' && !!window.Capacitor?.isNativePlatform?.();
// find a native plugin whichever way this Capacitor version exposes it
const nativePlugin = (name) => {
  if (!NATIVE) return null;
  const C = window.Capacitor;
  try { if (C.Plugins?.[name]) return C.Plugins[name]; } catch { /* ignore */ }
  try { if (C.registerPlugin) return C.registerPlugin(name); } catch { /* ignore */ }
  return null;
};
const BgGeo = nativePlugin('BackgroundGeolocation');
const nativeDiag = { err: '' }; // shown in the menu (GPS row) inside the Android app
const DEV_WHATSAPP = '9647701469591'; // 0770 146 9591 with Iraq code
const CLIP_DIST = [2000, 1000, 800, 500, 400, 300, 200, 150, 100, 50];
const distKey = (t) => (t >= 1000 ? `in_${t / 1000}km` : `in_${t}`);
// the recorded distance closest to d, if it is close enough to be honest (within ~15 %)
// only distances that are recorded (so the sentence is never half Arabic, half Kurdish); all of them if nothing is recorded yet
const usableDist = (list) => { const rec = list.filter((t) => hasClip(distKey(t))); return CLIP_DIST.some((t) => hasClip(distKey(t))) ? rec : list; };
const matchingClip = (d) => { const pool = usableDist(CLIP_DIST); if (!pool.length) return null; const t = pool.reduce((a, b) => (Math.abs(b - d) < Math.abs(a - d) ? b : a)); return Math.abs(t - d) <= Math.max(20, d * 0.15) ? t : null; };
import VoiceStudio from './VoiceStudio.jsx';
import './style.css';

/* ---------------- constants ---------------- */
const APP_VERSION = '45'; // shown as v1, v2, v3 … — add 1 on every update
// newest Android app build: keep it the same as versionCode in android-app/patch-android.mjs.
// Installed apps with an older build show a notice to download the new one.
const LATEST_APK_BUILD = 5;
// where the map opens: the user's last known place (any city in Iraq), or Sulaymaniyah the very first time
const DEFAULT_CENTER = (() => {
  try { const p = JSON.parse(localStorage.getItem('kw-last-pos')); if (Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) return p; } catch { /* ignore */ }
  return [35.5613, 45.43];
})();
const IRAQ_BBOX = '38.7,29.0,48.8,37.4';
const REPORT_TTL = { checkpoint: Infinity, traffic: 2, police: 2, crash: 2, hazard: 2, closure: 12, camera: Infinity, bump: Infinity }; // hours
const PERMANENT = ['camera', 'bump', 'checkpoint']; // stay on the map until removed
const ALERT_RADIUS = 300; // metres: chime + voice when this close
const SPEED_LIMITS = [30, 40, 50, 60, 70, 80, 100, 120];
const CAM_SVG = '<svg viewBox="0 0 32 32" width="26" height="26"><g fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9.5 21.5 5.2a1.6 1.6 0 0 1 2 1.1l1.6 6a1.6 1.6 0 0 1-1.1 2L7.5 18.6a1.6 1.6 0 0 1-2-1.1L4 11.5a1.6 1.6 0 0 1 1-2z" fill="#fff"/><path d="M25.2 10.6 28.5 9.7v5.5l-2.6.7"/><path d="M12 17.3l1.5 5.5M8 26.5h9"/></g><circle cx="20.6" cy="9.6" r="1.9" fill="#6d28d9"/><circle cx="8.3" cy="12.4" r="1.1" fill="#f43f5e"/></svg>';
// two cars hitting head-on (original drawing); a = car colour, b = background colour
const crashSvg = (a, b, size = 30) => `<svg viewBox="0 0 32 32" width="${size}" height="${size}"><g transform="translate(16.9 2.5) scale(-.9 .9) rotate(-9 9 19)"><path d="M1.5 21.5v-3.6c0-.9.6-1.6 1.4-1.8l1.9-.5 2.3-3.6c.3-.5.9-.8 1.5-.8h4.3c.6 0 1.1.3 1.4.8l2.2 3.6v5.9z" fill="${a}"/><path d="M7.6 15.4l1.6-2.5h3.2l1.5 2.5z" fill="${b}"/><circle cx="5.6" cy="21.8" r="2.3" fill="${b}" stroke="${a}" stroke-width="1.6"/><circle cx="13" cy="21.8" r="2.3" fill="${b}" stroke="${a}" stroke-width="1.6"/><circle cx="2.8" cy="18.2" r="1" fill="#ffd43b"/></g><g transform="translate(15.1 2.5) scale(.9) rotate(-13 9 19)"><path d="M1.5 21.5v-3.6c0-.9.6-1.6 1.4-1.8l1.9-.5 2.3-3.6c.3-.5.9-.8 1.5-.8h4.3c.6 0 1.1.3 1.4.8l2.2 3.6v5.9z" fill="${a}"/><path d="M7.6 15.4l1.6-2.5h3.2l1.5 2.5z" fill="${b}"/><circle cx="5.6" cy="21.8" r="2.3" fill="${b}" stroke="${a}" stroke-width="1.6"/><circle cx="13" cy="21.8" r="2.3" fill="${b}" stroke="${a}" stroke-width="1.6"/><circle cx="2.8" cy="18.2" r="1" fill="#ffd43b"/></g><path d="M16 3.5l1.2 3.3 3.1-1.6-1.3 3.3 3.4.7-3.2 1.4 1.6 3-3.2-1.4-1.6 3.1-1-3.3-3.4.9 2-2.8-3-1.6 3.4-.4-1-3.3 2.9 1.9z" fill="#ffd43b" stroke="${a === '#fff' ? '#fff' : '#b91c1c'}" stroke-width=".8" stroke-linejoin="round"/></svg>`;
const CRASH_SVG = crashSvg('#fff', '#ef4444', 30);
const BUMP_SVG = '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M2 17h4c2 0 3-7 6-7s4 7 6 7h4" fill="none" stroke="#3d2c00" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// traffic: three cars queued, white on red (original drawing)
const TRAFFIC_SVG = '<svg viewBox="0 0 40 40" width="30" height="30"><g fill="#fff"><rect x="4" y="21" width="15" height="9" rx="3"/><rect x="6.5" y="17" width="10" height="6" rx="2.2"/><circle cx="8" cy="31" r="2.2" fill="#7f1d1d"/><circle cx="15" cy="31" r="2.2" fill="#7f1d1d"/><rect x="21" y="21" width="15" height="9" rx="3"/><rect x="23.5" y="17" width="10" height="6" rx="2.2"/><circle cx="25" cy="31" r="2.2" fill="#7f1d1d"/><circle cx="32" cy="31" r="2.2" fill="#7f1d1d"/><rect x="12.5" y="7" width="15" height="8" rx="3" opacity=".75"/><rect x="15" y="4" width="10" height="5" rx="2" opacity=".75"/></g></svg>';
// checkpoint: a striped barrier arm on its post (original drawing)
const CHECK_SVG = '<svg viewBox="0 0 32 32" width="26" height="26"><rect x="4" y="9" width="5" height="19" rx="1.4" fill="#fff"/><rect x="2.5" y="26" width="8" height="3" rx="1" fill="#fff"/><g transform="rotate(-8 7 12)"><rect x="7" y="9.6" width="23" height="5.2" rx="2.6" fill="#fff"/><path d="M11 9.6h3.6l-2.6 5.2H8.4zM18.2 9.6h3.6l-2.6 5.2h-3.6zM25.4 9.6H29l-2.6 5.2h-3.6z" fill="#dc2626"/></g><circle cx="6.5" cy="12" r="2" fill="#dc2626"/></svg>';
const REPORTS = [
  { id: 'traffic', label: 'قەرەباڵغی', color: '#f43f5e', Icon: CarFront, glyph: '🚗', subs: ['قەرەباڵغی مامناوەند', 'قەرەباڵغی زۆر', 'وەستاو'] },
  { id: 'police', label: 'پۆلیس', color: '#3b82f6', Icon: Siren, glyph: '👮', subs: ['دیار', 'شاراوە', 'لای بەرامبەر'] },
  { id: 'crash', label: 'ڕووداو', color: '#ef4444', Icon: Car, glyph: CRASH_SVG, subs: ['بچووک', 'گەورە', 'لای بەرامبەر'] },
  { id: 'hazard', label: 'مەترسی', color: '#f59e0b', Icon: AlertTriangle, glyph: '⚠️', subs: ['شت لەسەر ڕێگا', 'چاڵ', 'ئۆتۆمبێلی وەستاو', 'ئاژەڵ', 'تەم/بەفر'] },
  { id: 'closure', label: 'داخراو', color: '#64748b', Icon: Ban, glyph: '⛔', subs: ['ڕێگا داخراوە', 'کاری ڕێگا'] },
  { id: 'checkpoint', label: 'خاڵی پشکنین', color: '#0f766e', Icon: Ban, glyph: CHECK_SVG, subs: ['خاڵی پشکنین', 'سەیطەرە'] },
  { id: 'camera', label: 'کامێرای خێرایی', color: '#8b5cf6', Icon: Camera, glyph: CAM_SVG, subs: ['کامێرای خێرایی', 'کامێرای ترافیک لایت', 'کامێرای مۆبایل'] },
  { id: 'bump', label: 'تاسە', color: '#eab308', Icon: Waves, glyph: BUMP_SVG, subs: ['تاسەی ئاسایی', 'تاسەی بەرز', 'چەند تاسەیەک'] },
];
const reportById = Object.fromEntries(REPORTS.map((r) => [r.id, r]));
const TURN_ICONS = { left: CornerUpLeft, right: CornerUpRight, 'slight-left': ArrowUpLeft, 'slight-right': ArrowUpRight, uturn: Undo2, roundabout: RotateCw, arrive: Flag, straight: ArrowUp };
const MODES = {
  car: { label: 'ئۆتۆمبێل', Icon: Car, offRoute: 50, arrive: 35, far: 400, near: 80 },
  foot: { label: 'پیادە', Icon: Footprints, offRoute: 30, arrive: 15, far: 120, near: 25 },
};

/* ---------------- small helpers ---------------- */
function useStored(key, initial) {
  const [v, setV] = useState(() => { try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : initial; } catch { return initial; } });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage blocked */ } }, [key, v]);
  return [v, setV];
}

const speak = (keys, enabled) => { if (enabled) say(keys); };

/* ---------------- locations people send (WhatsApp, Google Maps, geo:, our own links) ---------------- */
const SITE = 'https://kurdwaze-barzan.vercel.app';
const placeLink = (p, name) => `${SITE}/?at=${p[0].toFixed(6)},${p[1].toFixed(6)}${name ? `&n=${encodeURIComponent(name)}` : ''}`;
function parseLocation(raw) {
  if (!raw) return null;
  let s = String(raw).trim();
  try { s = decodeURIComponent(s.replace(/\+/g, ' ')); } catch { /* keep as is */ }
  const ok = (a, b) => { a = +a; b = +b; return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180 && !(a === 0 && b === 0) ? [a, b] : null; };
  const nm = s.match(/[?&]n=([^&]+)/); const lab = s.match(/\(([^)]+)\)\s*$/);
  const gp = s.match(/\/maps\/place\/([^/@?]+)/); // Google: /maps/place/<name>/@…
  const label = (nm && nm[1]) || (lab && lab[1]) || (gp && gp[1].trim()) || '';
  const N = '(-?\\d{1,2}(?:\\.\\d+)?)\\s*,\\s*(-?\\d{1,3}(?:\\.\\d+)?)';
  const tries = [
    new RegExp(`[?&](?:q|query|destination|daddr|ll|at|center|loc)=(?:loc:)?\\s*${N}`, 'i'),
    /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/,
    new RegExp(`@${N}`),
    new RegExp(`^geo:${N}`, 'i'),
    /mlat=(-?\d+\.\d+)&mlon=(-?\d+\.\d+)/,
    new RegExp(`^${N}$`), // plain "35.56, 45.43"
  ];
  for (const r of tries) { const m = s.match(r); if (m) { const p = ok(m[1], m[2]); if (p) return { pos: p, label }; } }
  const q = s.match(/[?&](?:q|query|destination|daddr)=([^&]+)/i);
  if (q) { const t = q[1].trim(); if (t && !/^-?\d/.test(t)) return { query: t }; }
  return null;
}

/* ---------------- sunrise / sunset (for the automatic dark map) ---------------- */
function sunTimes(date, lat, lng) {
  const r = Math.PI / 180;
  const n = Math.round(date / 864e5 + 2440587.5 - 2451545.0 + lng / 360); // today's solar noon (not tomorrow's in the afternoon)
  const Js = n - lng / 360;
  const M = (357.5291 + 0.98560028 * Js) % 360;
  const C = 1.9148 * Math.sin(M * r) + 0.02 * Math.sin(2 * M * r) + 0.0003 * Math.sin(3 * M * r);
  const L = (M + C + 180 + 102.9372) % 360;
  const Jt = 2451545.0 + Js + 0.0053 * Math.sin(M * r) - 0.0069 * Math.sin(2 * L * r);
  const dec = Math.asin(Math.sin(L * r) * Math.sin(23.4397 * r));
  const cosw = (Math.sin(-0.833 * r) - Math.sin(lat * r) * Math.sin(dec)) / (Math.cos(lat * r) * Math.cos(dec));
  const w = Math.acos(Math.max(-1, Math.min(1, cosw))) / r;
  const toMs = (J) => (J - 2440587.5) * 864e5;
  return { rise: toMs(Jt - w / 360), set: toMs(Jt + w / 360) };
}

/* ---------------- place search (Kurdish, Arabic and Latin) ---------------- */
// Kurdish letters and their Arabic look-alikes, so "سلێمانی" also finds "سليماني"
const TO_ARABIC = { 'ک': 'ك', 'ی': 'ي', 'ێ': 'ي', 'ە': 'ه', 'ۆ': 'و', 'ڵ': 'ل', 'ڕ': 'ر', 'ڤ': 'ف' };
const toArabic = (t) => t.replace(/[کیێەۆڵڕڤ]/g, (c) => TO_ARABIC[c]);
// Kurdish/Arabic script -> Latin, so "پارکی ئازادی" also finds "Azadi Park"
const LAT = { 'ا': 'a', 'آ': 'a', 'أ': 'a', 'إ': 'i', 'ب': 'b', 'پ': 'p', 'ت': 't', 'ث': 's', 'ج': 'j', 'چ': 'ch', 'ح': 'h', 'خ': 'kh', 'د': 'd', 'ذ': 'z', 'ر': 'r', 'ڕ': 'r', 'ز': 'z', 'ژ': 'zh', 'س': 's', 'ش': 'sh', 'ص': 's', 'ض': 'z', 'ط': 't', 'ظ': 'z', 'ع': '', 'غ': 'gh', 'ف': 'f', 'ڤ': 'v', 'ق': 'q', 'ک': 'k', 'ك': 'k', 'گ': 'g', 'ل': 'l', 'ڵ': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h', 'ە': 'a', 'ة': 'a', 'و': 'w', 'ۆ': 'o', 'ی': 'i', 'ي': 'i', 'ى': 'a', 'ێ': 'e', 'ئ': '', 'ء': '' };
function toLatin(t) {
  return t.replace(/[؀-ۿ]/g, (c) => (c in LAT ? LAT[c] : ''))
    .replace(/(^|[^a-z])w(?=[^aeiou]|$)/g, '$1u').replace(/([^aeiou ])w([^aeiou]|$)/g, '$1u$2') // و between consonants is "u"
    .replace(/\s+/g, ' ').trim();
}
// compare names across scripts: Latin skeleton without vowels
const skel = (t) => toLatin(String(t || '').toLowerCase()).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, '').replace(/[aeiouyw]/g, '').replace(/(.)\1+/g, '$1').trim();
const hasArabicScript = (t) => /[؀-ۿ]/.test(t);

// words that mean a kind of place, in Kurdish, Arabic and English
const CAT_WORDS = {
  fuel: /بەنزین|بنزین|پەترۆڵ|بترول|محطة|وقود|كازية|fuel|petrol|gas station|benzin/i,
  hospital: /نەخۆشخانە|مستشفى|مستشفي|نەخۆشخانه|کلینیک|عيادة|hospital|clinic/i,
  pharmacy: /دەرمانخانە|دەرمان خانە|صيدلية|صيدليه|pharmacy|drugstore/i,
  food: /چێشتخانە|خواردن|مطعم|كافيه|کافێ|restaurant|cafe|food/i,
  bank: /بانک|بنك|مصرف|صراف|atm/i,
  mosque: /مزگەوت|مسجد|جامع|mosque/i,
  parking: /پارکینگ|وەستگە|موقف|parking/i,
};

// direct first; if that server is blocked, slow or busy, ask it through our own server (/api/geo)
async function fetchJson(direct, viaUs, signal) {
  try {
    const r = await fetch(direct, { signal });
    if (r.ok) return await r.json();
  } catch (e) { if (e.name === 'AbortError') throw e; }
  const r2 = await fetch(viaUs, { signal });
  if (!r2.ok) throw new Error('search');
  return r2.json();
}
async function photon(q, lat, lon, signal) {
  const qs = `q=${encodeURIComponent(q)}&limit=10&lat=${lat}&lon=${lon}&bbox=${IRAQ_BBOX}`;
  const d = await fetchJson(`https://photon.komoot.io/api/?${qs}`, `/api/geo?s=photon&${qs}`, signal);
  return (d.features || []).map((f) => {
    const p = f.properties || {};
    const sub = [p.street, p.district, p.city || p.county, p.state].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i && x !== p.name);
    return { id: `${(p.osm_type || '').toLowerCase()}${p.osm_id}`, name: p.name || p.street || p.city || q, address: sub.join('، '), pos: [f.geometry.coordinates[1], f.geometry.coordinates[0]], names: [p.name] };
  });
}
async function nominatim(q, lat, lon, signal) {
  const box = `${lon - 0.6},${lat + 0.6},${lon + 0.6},${lat - 0.6}`;
  const qs = `format=jsonv2&limit=10&countrycodes=iq&namedetails=1&addressdetails=1&accept-language=ckb,ar,en&viewbox=${box}&q=${encodeURIComponent(q)}`;
  const d = await fetchJson(`https://nominatim.openstreetmap.org/search?${qs}`, `/api/geo?s=nominatim&${qs}`, signal);
  return d.map((x) => {
    const n = x.namedetails || {}; const a = x.address || {};
    const name = n['name:ckb'] || n['name:ku-Arab'] || n.name || x.display_name.split(',')[0];
    const other = [n['name:en'], n['name:ar'], n['name:ku'], n.name].filter((v) => v && v !== name);
    const sub = [a.road, a.suburb || a.neighbourhood, a.city || a.town || a.village, a.state].filter(Boolean).filter((v, i, arr) => arr.indexOf(v) === i && v !== name);
    return { id: `${(x.osm_type || '')[0] || 'x'}${x.osm_id || x.place_id}`, name, address: sub.join('، '), pos: [+x.lat, +x.lon], names: [name, ...other], alt: other[0] || '', imp: x.importance || 0 };
  });
}

async function searchPlaces(q, near, signal) {
  const [lat, lon] = near || DEFAULT_CENTER;
  // coordinates or a map link pasted into the search box
  const loc = parseLocation(q);
  if (loc?.pos) return [{ id: 'loc', name: loc.label || 'شوێنی دیاریکراو', address: `${loc.pos[0].toFixed(5)}, ${loc.pos[1].toFixed(5)}`, pos: loc.pos }];
  // the same words in other scripts
  const variants = [q];
  if (hasArabicScript(q)) { const ar = toArabic(q); if (ar !== q) variants.push(ar); const la = toLatin(q); if (la.length > 2) variants.push(la); }
  const jobs = variants.map((v) => photon(v, lat, lon, signal));
  if (q.trim().length >= 3) jobs.push(nominatim(q, lat, lon, signal)); // Nominatim allows few requests: one per search
  // a kind of place ("دەرمانخانە", "صيدلية", "pharmacy"): nearest ones first
  const cat = CATEGORIES.find((c) => CAT_WORDS[c.id]?.test(q));
  if (cat) jobs.push(fetchNearby(cat, [lat, lon]).then((xs) => xs.slice(0, 12).map((x) => ({ ...x, isCat: true }))));
  const settled = await Promise.allSettled(jobs);
  if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
  const all = settled.flatMap((s) => (s.status === 'fulfilled' ? s.value : []));
  if (!all.length && settled.every((s) => s.status === 'rejected')) throw new Error('search');
  // merge: same place from two sources (same id, or same name within 120 m)
  // which name to show: Kurdish first, then Arabic, then Latin
  const rank = (t) => (/[ێۆڵڕەڤگچپژ]|ی|ک/.test(t || '') ? 3 : hasArabicScript(t) ? 2 : 1);
  const words = (t) => skel(t).split(' ').filter((w) => w.length >= 2);
  const out = [];
  for (const x of all) {
    const xw = words(x.name);
    const dup = out.find((y) => y.id === x.id || (haversine(y.pos, x.pos) < 150 && (skel(y.name) === skel(x.name) || words(y.name).some((w) => xw.includes(w)))));
    if (dup) {
      dup.names = [...(dup.names || [dup.name]), ...(x.names || [x.name])];
      if (rank(x.name) > rank(dup.name)) dup.name = x.name;
      if (!dup.address && x.address) dup.address = x.address;
      dup.imp = Math.max(dup.imp || 0, x.imp || 0); dup.isCat = dup.isCat || x.isCat; dup.emoji = dup.emoji || x.emoji;
      continue;
    }
    out.push({ ...x, names: x.names || [x.name] });
  }
  // one other-script name under the main one (e.g. "Azadi Park")
  out.forEach((x) => { x.alt = [...new Set(x.names)].find((n) => n && n !== x.name && rank(n) !== rank(x.name)) || ''; });
  // rank: how well the name matches (in any script), then how near it is
  const qs = skel(q);
  const score = (x) => {
    const ns = (x.names?.length ? x.names : [x.name]).map(skel).filter(Boolean);
    let m = 0;
    for (const n of ns) { if (n === qs) m = Math.max(m, 4); else if (n.startsWith(qs)) m = Math.max(m, 3); else if (n.includes(qs)) m = Math.max(m, 2); else {
        const qw = qs.split(' ').filter((w) => w.length > 1), nw = n.split(' ');
        if (qw.length && qw.every((w) => nw.some((t) => t.startsWith(w)))) m = Math.max(m, 3); // all words, any order ("پارکی ئازادی" = "Azadi Park")
        else if (qw.some((w) => n.includes(w))) m = Math.max(m, 1);
      } }
    const km = haversine([lat, lon], x.pos) / 1000;
    return m * 2 + (x.isCat ? 3 : 0) + (x.imp || 0) - Math.log10(1 + km);
  };
  return out.map((x) => ({ ...x, address: x.alt && !x.address.includes(x.alt) ? [x.alt, x.address].filter(Boolean).join(' · ') : x.address, _s: score(x) }))
    .sort((a, b) => b._s - a._s).slice(0, 15);
}

async function reverseGeocode(pos) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&accept-language=ckb,ar,en&lat=${pos[0]}&lon=${pos[1]}`);
    const d = await r.json();
    const a = d.address || {};
    return { name: d.name || a.road || a.neighbourhood || a.suburb || 'شوێنی دیاریکراو', address: [a.road, a.suburb || a.neighbourhood, a.city || a.town || a.village, a.state].filter(Boolean).join('، ') };
  } catch { return { name: 'شوێنی دیاریکراو', address: `${pos[0].toFixed(5)}, ${pos[1].toFixed(5)}` }; }
}

/* ---------------- speed cameras + speed bumps from OpenStreetMap ---------------- */
const OVERPASS = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
// ask our own /api/overpass first (no browser blocking, cached by Vercel), then public servers directly
async function overpass(q) {
  try {
    const r = await fetch(`/api/overpass?data=${encodeURIComponent(q)}`);
    if (r.ok) return await r.json();
  } catch { /* fall through */ }
  for (const url of OVERPASS) {
    try {
      const r = await fetch(url, { method: 'POST', body: `data=${encodeURIComponent(q)}`, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
      if (r.ok) return await r.json();
    } catch { /* next */ }
  }
  throw new Error('overpass');
}
const osmName = (t) => t['name:ckb'] || t.name || t['name:ar'] || t['name:en'] || '';
const BUMP_KINDS = 'bump|hump|table|cushion|yes|dip|speed_bump|speed_hump|rumble_strip';
async function fetchOsmHazards([s, w, n, e]) {
  const b = `${s.toFixed(4)},${w.toFixed(4)},${n.toFixed(4)},${e.toFixed(4)}`;
  const q = `[out:json][timeout:25];(node["highway"="speed_camera"](${b});node["traffic_calming"~"^(${BUMP_KINDS})$"](${b});way["traffic_calming"~"^(${BUMP_KINDS})$"](${b}););out center 3000;`;
  {
    {
      const d = await overpass(q);
      return (d.elements || []).map((el) => {
        const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon;
        if (lat == null) return null;
        const tags = el.tags || {};
        const camera = tags.highway === 'speed_camera';
        const limit = parseInt(tags.maxspeed, 10);
        return { id: `o${el.type[0]}${el.id}`, type: camera ? 'camera' : 'bump', sub: camera ? 'کامێرای خێرایی' : 'تاسە', ...(camera && limit > 0 ? { limit } : {}), pos: [lat, lon], t: 0, source: 'osm' };
      }).filter(Boolean);
    }
  }
}

/* ---------------- speed limits of nearby roads (OSM maxspeed) ---------------- */
async function fetchRoadLimits(p) {
  const lat = p[0].toFixed(3), lon = p[1].toFixed(3); // ~100 m grid so answers are cached and shared
  const d = await overpass(`[out:json][timeout:20];way(around:1500,${lat},${lon})["highway"]["maxspeed"];out tags geom;`);
  return (d.elements || []).map((w) => {
    const limit = parseInt(w.tags?.maxspeed, 10);
    if (!(limit > 0) || !w.geometry?.length) return null;
    const coords = w.geometry.map((g) => [g.lat, g.lon]);
    return { limit, coords, cum: cumulative(coords) };
  }).filter(Boolean);
}

/* ---------------- nearby places by category ---------------- */
const CATEGORIES = [
  { id: 'fuel', label: 'بەنزینخانە', emoji: '⛽', q: '["amenity"="fuel"]' },
  { id: 'hospital', label: 'نەخۆشخانە', emoji: '🏥', q: '["amenity"~"^(hospital|clinic)$"]' },
  { id: 'pharmacy', label: 'دەرمانخانە', emoji: '💊', q: '["amenity"="pharmacy"]' },
  { id: 'food', label: 'چێشتخانە', emoji: '🍽️', q: '["amenity"~"^(restaurant|fast_food|cafe)$"]' },
  { id: 'bank', label: 'بانک و ATM', emoji: '🏧', q: '["amenity"~"^(bank|atm)$"]' },
  { id: 'mosque', label: 'مزگەوت', emoji: '🕌', q: '["amenity"="place_of_worship"]["religion"="muslim"]' },
  { id: 'parking', label: 'پارکینگ', emoji: '🅿️', q: '["amenity"="parking"]' },
];
async function fetchNearby(cat, p) {
  const lat = p[0].toFixed(3), lon = p[1].toFixed(3);
  const d = await overpass(`[out:json][timeout:20];nwr${cat.q}(around:7000,${lat},${lon});out center 60;`);
  return (d.elements || []).map((el) => {
    const la = el.lat ?? el.center?.lat, lo = el.lon ?? el.center?.lon;
    if (la == null) return null;
    const t = el.tags || {};
    const addr = [t['addr:street'], t['addr:city']].filter(Boolean).join('، ');
    return { id: `c${el.type[0]}${el.id}`, name: osmName(t) || cat.label, address: addr || cat.label, pos: [la, lo], emoji: cat.emoji };
  }).filter(Boolean).sort((a, b) => haversine(p, a.pos) - haversine(p, b.pos)).slice(0, 40);
}
const bboxAround = (p, km = 12) => { const dLat = km / 111, dLng = km / (111 * Math.cos((p[0] * Math.PI) / 180)); return [p[0] - dLat, p[1] - dLng, p[0] + dLat, p[1] + dLng]; };
const bboxOfRoute = (coords) => { let s = 90, w = 180, n = -90, e = -180; coords.forEach(([la, ln]) => { s = Math.min(s, la); n = Math.max(n, la); w = Math.min(w, ln); e = Math.max(e, ln); }); return [s - 0.01, w - 0.01, n + 0.01, e + 0.01]; };

/* ---------------- routing (car + walking) ---------------- */
const ROUTERS = {
  car: ['https://routing.openstreetmap.de/routed-car/route/v1/driving', 'https://router.project-osrm.org/route/v1/driving'],
  foot: ['https://routing.openstreetmap.de/routed-foot/route/v1/driving'],
};
// Trucks: Valhalla (FOSSGIS public server) with the truck profile — keeps off roads closed to lorries and
// respects height/weight/width limits where OpenStreetMap has them. Answer comes in the same (OSRM) shape.
function decodePolyline6(str) {
  const out = []; let i = 0, lat = 0, lng = 0;
  while (i < str.length) {
    for (const k of [0, 1]) {
      let b, shift = 0, res = 0;
      do { b = str.charCodeAt(i++) - 63; res |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
      const d = res & 1 ? ~(res >> 1) : res >> 1;
      if (k === 0) lat += d; else lng += d;
    }
    out.push([lng / 1e6, lat / 1e6]);
  }
  return out;
}
async function fetchTruckData(from, to) {
  const q = { locations: [{ lat: from[0], lon: from[1] }, { lat: to[0], lon: to[1] }], costing: 'truck', alternates: 2, format: 'osrm', directions_options: { units: 'kilometers' } };
  const r = await fetch(`https://valhalla1.openstreetmap.de/route?json=${encodeURIComponent(JSON.stringify(q))}`);
  if (!r.ok) throw new Error('truck');
  const d = await r.json();
  if (d.code !== 'Ok' || !d.routes?.length) throw new Error('truck');
  d.routes.forEach((rt) => { if (typeof rt.geometry === 'string') rt.geometry = { coordinates: decodePolyline6(rt.geometry) }; });
  return d;
}

async function fetchRoutes(from, to, mode = 'car', vehicle = 'sedan') {
  let data = null, truck = false;
  if (mode === 'car' && vehicle === 'truck') {
    try { data = await fetchTruckData(from, to); truck = true; } catch { /* fall back to the normal car route */ }
  }
  for (const base of data ? [] : ROUTERS[mode]) {
    try {
      const r = await fetch(`${base}/${from[1]},${from[0]};${to[1]},${to[0]}?alternatives=${mode === 'car' ? 3 : 'false'}&overview=full&geometries=geojson&steps=true`);
      if (!r.ok) continue;
      const d = await r.json();
      if (d.code === 'Ok' && d.routes?.length) { data = d; break; }
    } catch { /* try next server */ }
  }
  if (!data) throw new Error('route');
  return data.routes.slice(0, 3).map((rt, i) => {
    const coords = rt.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
    const cum = cumulative(coords);
    let hint = 0;
    const steps = (rt.legs[0]?.steps || []).map((s) => {
      const snap = snapToLine([s.maneuver.location[1], s.maneuver.location[0]], coords, cum, hint);
      hint = snap.index;
      return { ...s, along: snap.along, text: instruction(s), icon: iconKey(s) };
    });
    const clean = cleanSteps(steps, coords, cum, mode);
    const named = steps.filter((s) => streetName(s)).sort((a, b) => b.distance - a.distance)[0];
    // walking: use a steady 4.8 km/h if the server returns an unrealistic time
    const duration = mode === 'foot' ? Math.max(rt.duration, rt.distance / 1.33) : rt.duration;
    return { id: i, mode, coords, cum, steps: clean, distance: rt.distance, duration, via: named ? streetName(named) : '', truck };
  });
}

/* ---------------- a stretch of road around a point (for traffic reports) ---------------- */
function sliceLine(coords, cum, a, b) {
  a = Math.max(0, a); b = Math.min(cum[cum.length - 1], b);
  const out = [pointAlong(coords, cum, a).p];
  for (let i = 0; i < coords.length; i++) if (cum[i] > a && cum[i] < b) out.push(coords[i]);
  out.push(pointAlong(coords, cum, b).p);
  return out;
}
const sameP = (p, q) => Math.abs(p[0] - q[0]) < 1e-7 && Math.abs(p[1] - q[1]) < 1e-7;
async function roadAround(p, half) {
  const d = await overpass(`[out:json][timeout:20];way(around:${half + 100},${p[0].toFixed(5)},${p[1].toFixed(5)})["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential)(_link)?$"];out geom;`);
  const ways = (d.elements || []).filter((w) => w.geometry?.length > 1).map((w) => w.geometry.map((g) => [g.lat, g.lon]));
  if (!ways.length) return [];
  let best = null;
  for (const c of ways) { const sn = snapToLine(p, c, cumulative(c)); if (!best || sn.dist < best.dist) best = { c, dist: sn.dist }; }
  // join the next pieces of the same road at both ends (roads are cut at every junction), keeping the straightest one
  let line = best.c.slice();
  const used = new Set([best.c]);
  const extend = (atEnd) => {
    for (let n = 0; n < 25; n++) {
      const end = atEnd ? line[line.length - 1] : line[0];
      const before = atEnd ? line[line.length - 2] : line[1];
      const h0 = bearing(before, end);
      let pick = null;
      for (const c of ways) {
        if (used.has(c)) continue;
        let seg = null;
        if (sameP(c[0], end)) seg = c; else if (sameP(c[c.length - 1], end)) seg = c.slice().reverse();
        if (!seg) continue;
        const turn = Math.abs(((bearing(seg[0], seg[1]) - h0 + 540) % 360) - 180);
        if (turn < 50 && (!pick || turn < pick.turn)) pick = { c, seg, turn };
      }
      if (!pick) return;
      used.add(pick.c);
      line = atEnd ? [...line, ...pick.seg.slice(1)] : [...pick.seg.slice(1).reverse(), ...line];
    }
  };
  extend(true); extend(false);
  const cum = cumulative(line);
  const sn = snapToLine(p, line, cum);
  return sliceLine(line, cum, sn.along - half, sn.along + half);
}

// Turn the raw router steps into the turns a driver actually needs to hear.
const angleDiff = (a, b) => ((b - a + 540) % 360) - 180; // -180..180, + = right
function headingAt(coords, cum, d, span = 30) {
  const a = pointAlong(coords, cum, Math.max(0, d - span)).p, b = pointAlong(coords, cum, d + span).p;
  return bearing(a, b);
}
function modifierFromAngle(t) {
  const a = Math.abs(t);
  if (a < 20) return 'straight';
  if (a > 150) return 'uturn';
  const side = t > 0 ? 'right' : 'left';
  if (a < 50) return `slight ${side}`;
  if (a > 115) return `sharp ${side}`;
  return side;
}
function cleanSteps(steps, coords, cum, mode) {
  if (steps.length < 2) return steps;
  const out = [steps[0]];
  const minGap = mode === 'car' ? 80 : 25;
  for (let i = 1; i < steps.length; i++) {
    const s = steps[i];
    const t = s.maneuver?.type, m = s.maneuver?.modifier;
    if (t !== 'arrive') {
      // real turn angle measured on the route itself
      const turn = angleDiff(headingAt(coords, cum, s.along - 35, 25), headingAt(coords, cum, s.along + 35, 25));
      // "continue / new name / keep straight" with no real bend: nothing to say
      if ((t === 'new name' || t === 'continue' || t === 'notification' || (t === 'turn' && m === 'straight')) && Math.abs(turn) < 25) continue;
      if ((t === 'fork' || t === 'merge') && Math.abs(turn) < 12 && (m === 'straight' || !m)) continue;
      // forks and ramps that came without a side: take the side from the road shape itself
      if (['fork', 'on ramp', 'off ramp', 'end of road'].includes(t) && !/left|right/.test(m || '') && Math.abs(turn) >= 8) {
        const side = turn > 0 ? 'right' : 'left';
        const fixed = { ...s, maneuver: { ...s.maneuver, modifier: t === 'end of road' ? side : `slight ${side}` } };
        out.push({ ...fixed, text: instruction(fixed), icon: iconKey(fixed) });
        continue;
      }
      // two turns very close together (often a roundabout that isn't mapped as one): say the overall direction once
      const ring = (x) => x && ['roundabout', 'rotary', 'arrive'].includes(x.maneuver?.type);
      let j = i;
      while (!ring(s) && steps[j + 1] && !ring(steps[j + 1]) && steps[j + 1].along - steps[j].along < minGap) j++;
      if (j > i) {
        const last = steps[j];
        const net = angleDiff(headingAt(coords, cum, s.along - 40, 30), headingAt(coords, cum, last.along + 40, 30));
        const merged = { ...s, maneuver: { ...s.maneuver, type: 'turn', modifier: modifierFromAngle(net) }, name: last.name || s.name, ref: last.ref || s.ref };
        out.push({ ...merged, text: instruction(merged), icon: iconKey(merged) });
        i = j;
        continue;
      }
    }
    out.push(s);
  }
  return out;
}

/* ---------------- app ---------------- */
function App() {
  const mapEl = useRef(null);
  const M = useRef(null);

  // persistent
  const [places, setPlaces] = useStored('kw-places', { home: null, work: null });
  const [recents, setRecents] = useStored('kw-recents', []);
  const [reports, setReports] = useStored('kw-reports-v2', []);
  const [voiceOn, setVoiceOn] = useStored('kw-voice', true);
  const [theme, setTheme] = useStored('kw-theme', 'auto');
  const [mode, setMode] = useStored('kw-mode', 'car');
  const [stats, setStats] = useState(null); // admin: user numbers
  const [sat, setSat] = useStored('kw-sat', false); // aerial photo map
  const KnAudio = useMemo(() => (NATIVE && window.Capacitor.isPluginAvailable?.('KnAudio') ? nativePlugin('KnAudio') : null), []); // only in app 1.3+
  // v45: no setting any more — with Bluetooth the voice goes to the car as a call (heard over radio or music), without it on the phone
  useEffect(() => { setVoiceRoute(KnAudio ? 'auto' : 'media', KnAudio); }, [KnAudio]);
  const [showAdded, setShowAdded] = useState(false); // admin: list of cameras/bumps/checkpoints people added
  const [vehicle, setVehicle] = useStored('kw-vehicle', 'sedan');
  useEffect(() => { if (!VEHICLES[vehicle]) setVehicle('sedan'); }, [vehicle]); // e.g. the removed pickup

  // ui
  const [sheet, setSheet] = useState('home'); // home | search | place | routes | nav | report | arrived | menu
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [listening, setListening] = useState(false);
  const [toast, setToast] = useState(null);
  const [savingFor, setSavingFor] = useState(null);

  // location
  const [pos, setPos] = useState(null);
  const [heading, setHeading] = useState(0);
  const [speed, setSpeed] = useState(0);
  const [gpsState, setGpsState] = useState('idle');
  const lastFix = useRef(null);
  const lastFixAt = useRef(0);
  const gpsLostSaid = useRef(false);

  // place + routes
  const [place, setPlace] = useState(null);
  const [routeSets, setRouteSets] = useState({ car: null, foot: null }); // arrays, or 'loading' / 'error'
  const [routeIdx, setRouteIdx] = useState(0);

  // navigation
  const [nav, setNav] = useState(null);
  const [follow, setFollow] = useState(true);
  const [demo, setDemo] = useState(false);
  const spoken = useRef({});
  const lastReroute = useRef(0);
  const alerted = useRef({});
  const lastTouch = useRef(0);
  const lastBumpBell = useRef(0);
  const justAdded = useRef(null);

  const [reportType, setReportType] = useState(null);
  const [showAdmin, setShowAdmin] = useState(() => /[?&]admin\b/.test(window.location.search));
  const adminTaps = useRef(0);
  const [attrVisible, setAttrVisible] = useState(true);
  useEffect(() => { const t = setTimeout(() => setAttrVisible(false), 6000); return () => clearTimeout(t); }, []);
  const menuFrom = useRef('home');
  const openMenu = () => { menuFrom.current = sheet === 'menu' ? menuFrom.current : sheet; setSheet('menu'); };
  const closeMenu = () => setSheet(menuFrom.current === 'nav' && !nav ? 'home' : menuFrom.current || 'home');

  const [, setClockTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setClockTick((n) => n + 1), 60000); return () => clearInterval(t); }, []);
  // automatic: dark from sunset to sunrise where you are (e.g. 16:47 in December, 19:17 in June in Sulaymaniyah)
  const sunAt = pos || DEFAULT_CENTER;
  const night = (() => { const now = Date.now(); const t = sunTimes(now, sunAt[0], sunAt[1]); return now < t.rise || now > t.set; })();
  const dark = theme === 'dark' || (theme === 'auto' && night);
  const flash = useCallback((text, kind = 'ok') => setToast({ text, kind, t: Date.now() }), []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 3000); return () => clearTimeout(t); }, [toast]);

  const routes = Array.isArray(routeSets[mode]) ? routeSets[mode] : [];
  const routesLoading = routeSets[mode] === 'loading';

  const [shipped, setShipped] = useState([]); // bumps/cameras that ship with the app (public/hazards.json)
  const [hidden, setHiddenRaw] = useStored('kw-hidden', []);
  const setHidden = useCallback((f) => setHiddenRaw((h) => (typeof f === 'function' ? f(h) : f).slice(-3000)), [setHiddenRaw]);
  useEffect(() => {
    fetch('/hazards.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : [])).then((a) => {
      if (Array.isArray(a)) setShipped(a.filter((x) => x && x.type && Array.isArray(x.pos)).map((x, i) => ({ ...x, id: `s${i}-${x.type}`, t: x.t || 0, shipped: true })));
    }).catch(() => {});
  }, []);
  const myReports = useMemo(() => reports.filter((r) => Date.now() - r.t < (REPORT_TTL[r.type] || 6) * 3600e3), [reports]);
  useEffect(() => { if (myReports.length !== reports.length) setReports(myReports); }, [myReports, reports.length, setReports]);
  const osmOn = true; // always on for everyone
  const [osmHaz, setOsmHaz] = useState(() => { try { return JSON.parse(localStorage.getItem('kw-osm-haz')) || { items: [] }; } catch { return { items: [] }; } });
  const [cloud, setCloud] = useState({ on: false, items: [] });
  const [removed, setRemoved] = useState(() => new Set());
  const [edits, setEdits] = useState(() => new Map());
  const [admin, setAdmin] = useState(null); // email when the signed-in user is the admin
  useEffect(() => {
    const stops = [];
    initShared().then(async (ok) => {
      if (!ok) return;
      setCloud((c) => ({ ...c, on: true }));
      // count this phone once a day (anonymous)
      const kind = NATIVE ? 'android' : (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) ? 'iphone' : 'web';
      setTimeout(() => pingDevice(kind, APP_VERSION), 4000);
      stops.push(watchReports((items) => setCloud({ on: true, items }), () => setCloud((c) => ({ ...c, error: true }))));
      stops.push(watchRemoved(setRemoved));
      stops.push(watchEdits(setEdits));
      if (adminEmail()) stops.push(await onAdmin(setAdmin));
    });
    return () => stops.forEach((f) => f && f());
  }, []);
  const isAdmin = !!admin && !admin.startsWith('not:');
  const liveReports = useMemo(() => {
    const now = Date.now();
    // cameras and bumps can never be removed for everyone by votes (only hidden on one phone); temporary reports vanish after 2 'gone' votes
    const cloudLive = cloud.items.filter((r) => r.expiresAt > now && (PERMANENT.includes(r.type) || r.down < Math.max(2, r.up + 1)));
    const out = [];
    const grid = new Map(); // ~30 m cells: only nearby items are compared
    const cell = (p) => [Math.floor(p[0] / 0.0003), Math.floor(p[1] / 0.0003)];
    const near = (x) => {
      const [a, b] = cell(x.pos);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const list = grid.get(`${a + i},${b + j}`);
        if (list && list.some((m) => m.type === x.type && haversine(m.pos, x.pos) < 20)) return true;
      }
      return false;
    };
    const put = (x) => { const [a, b] = cell(x.pos); const k = `${a},${b}`; (grid.get(k) || grid.set(k, []).get(k)).push(x); out.push(x); };
    cloudLive.forEach(put);
    myReports.forEach((x) => { if (!near(x)) put(x); });
    const hiddenSet = new Set(hidden);
    const add = (list) => list.forEach((x) => { if (!hiddenSet.has(x.id) && !removed.has(hazardKey(x)) && !near(x)) put(x); });
    add(shipped);
    if (osmOn) add(osmHaz.items || []);
    if (edits.size) {
      const fixes = [...edits].map(([k, l]) => { const m = k.match(/^camera@([\d.]+),([\d.]+)$/); return m && { pos: [+m[1], +m[2]], l }; }).filter(Boolean);
      for (let i = 0; i < out.length; i++) {
        if (out[i].type !== 'camera') continue;
        const k = hazardKey(out[i]);
        const f = edits.has(k) ? { l: edits.get(k) } : fixes.find((e) => haversine(e.pos, out[i].pos) < 25);
        if (f) { const x = { ...out[i] }; if (f.l) x.limit = f.l; else delete x.limit; out[i] = x; }
      }
    }
    // older saved or shared items still use the old word "تاس": show "تاسە"
    for (let i = 0; i < out.length; i++) {
      const x = out[i];
      if (x.type === 'bump' && x.sub && /تاس(?!ە)/.test(x.sub)) out[i] = { ...x, sub: x.sub.replace(/تاسێک/g, 'تاسەیەک').replace(/تاسی/g, 'تاسەی').replace(/تاس(?!ە)/g, 'تاسە') };
    }
    return out;
  }, [myReports, shipped, hidden, osmHaz, osmOn, cloud, removed, edits]);

  /* ----- keep floating buttons right above whatever panel is open ----- */
  const rootRef = useRef(null);
  const [panelH, setPanelH] = useState(0);
  const [homeMode, setHomeMode] = useState('normal'); // mini | normal | open
  useEffect(() => {
    const root = rootRef.current; if (!root) return;
    const panel = root.querySelector('.kw-sheet, .kw-navbar');
    const apply = () => {
      const desktop = window.innerWidth >= 900;
      const h = panel && !desktop ? panel.getBoundingClientRect().height : 0;
      setPanelH(h);
      root.style.setProperty('--fab-bottom', `${desktop ? 24 : Math.round(h + 16)}px`);
      root.style.setProperty('--attr-bottom', `${desktop ? 0 : Math.round(h)}px`);
    };
    apply();
    if (!panel || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(apply); ro.observe(panel);
    window.addEventListener('resize', apply);
    return () => { ro.disconnect(); window.removeEventListener('resize', apply); };
  }, [sheet, homeMode, recents.length, !!nav]); // eslint-disable-line

  const osmBusy = useRef(0);
  const [osmState, setOsmState] = useState('');
  const loadOsm = useCallback((bbox, center) => {
    if (Date.now() - osmBusy.current < 45000) return;
    osmBusy.current = Date.now();
    setOsmState('loading');
    fetchOsmHazards(bbox).then((items) => {
      setOsmState('ok');
      setOsmHaz((old) => {
        const byId = new Map((old.items || []).map((x) => [x.id, x]));
        items.forEach((x) => byId.set(x.id, x));
        const v = { at: center, t: Date.now(), items: [...byId.values()].slice(-6000) };
        try { localStorage.setItem('kw-osm-haz', JSON.stringify(v)); } catch { /* full */ }
        return v;
      });
    }).catch(() => { setOsmState('error'); osmBusy.current = Date.now() - 30000; });
  }, []);

  /* ----- create the map once ----- */
  const handlersRef = useRef({});
  useEffect(() => {
    M.current = createMap(mapEl.current, DEFAULT_CENTER, {
      onUserMove: () => handlersRef.current.onUserMove?.(),
      onLongPress: (p) => handlersRef.current.onLongPress?.(p),
      onRouteClick: (i) => handlersRef.current.onRouteClick?.(i),
      onViewMove: (c) => handlersRef.current.onViewMove?.(c), // v43: was missing, so markers only showed near the GPS point
    });
    return () => { M.current?.destroy(); M.current = null; };
  }, []);

  const [voiceInfo, setVoiceInfo] = useState({ total: 0, ready: 0 });
  useEffect(() => { loadVoice().then(() => setVoiceInfo(voiceStats())); }, [sheet]);

  useEffect(() => { M.current?.setTheme(dark ? 'dark' : 'light'); document.documentElement.dataset.theme = dark ? 'dark' : 'light'; if (!sat) M.current?.setSatellite(false); }, [dark]); // eslint-disable-line
  useEffect(() => { M.current?.setSatellite(sat); if (!sat) M.current?.setTheme(dark ? 'dark' : 'light'); }, [sat]); // eslint-disable-line

  const dropPin = useCallback(async (p) => {
    if (nav) return;
    navigator.vibrate?.(30);
    setPlace({ name: '…', address: '', pos: p });
    setRouteSets({ car: null, foot: null });
    setSheet('place');
    const info = await reverseGeocode(p);
    setPlace((cur) => (cur && cur.pos === p ? { ...info, pos: p } : cur));
    // saved as home/work (or routed to) before the name arrived: give those the real name too
    const fix = (x) => (x && x.pos === p && x.name === '…' ? { ...x, ...info, pos: p } : x);
    setPlaces((ps) => ({ home: fix(ps.home), work: fix(ps.work) }));
    setRecents((rs) => rs.map(fix));
  }, [nav]);
  handlersRef.current = {
    onUserMove: () => { setFollow(false); lastTouch.current = Date.now(); },
    onViewMove: (c) => setViewAt(c),
    onLongPress: dropPin,
    onRouteClick: (i) => i != null && setRouteIdx(+i),
  };

  /* ----- navigation-time derived position (snapped onto the route) ----- */
  const navView = useMemo(() => {
    if (!nav || !pos) return null;
    const r = nav.route;
    const { p, i } = pointAlong(r.coords, r.cum, nav.along);
    const ahead = pointAlong(r.coords, r.cum, nav.along + (r.mode === 'foot' ? 8 : 25)).p;
    const onRoute = nav.offDist < 25;
    return { pos: onRoute ? p : pos, heading: onRoute ? bearing(p, ahead) : heading, index: i };
  }, [nav, pos, heading]);

  // user marker
  useEffect(() => {
    if (!M.current || !pos) return;
    const kind = nav ? nav.route.mode : 'dot';
    M.current.setUser(navView?.pos || pos, navView?.heading ?? heading, kind, vehicle);
  }, [pos, heading, nav, navView, vehicle]);

  // destination + route lines
  useEffect(() => {
    if (!M.current) return;
    const target = nav ? nav.route.coords[nav.route.coords.length - 1] : place?.pos;
    M.current.setDestination(target || null);
    if (nav) M.current.setRoutes([nav.route], 0, nav.route.mode, navView ? { pos: navView.pos, index: navView.index } : null);
    else M.current.setRoutes(sheet === 'routes' ? routes : [], routeIdx, mode);
  }, [place, routes, routeIdx, nav, navView, sheet, mode]);

  // fit preview
  useEffect(() => { if (!nav && sheet === 'routes' && routes.length) M.current?.fitRoutes(routes); }, [routes, nav, sheet]);

  // cameras + bumps from OpenStreetMap around me (refreshed when I move 8 km or after a week)
  useEffect(() => {
    if (!osmOn || !pos) return;
    if (osmHaz.at && haversine(osmHaz.at, pos) < 8000 && Date.now() - osmHaz.t < 7 * 864e5) return;
    loadOsm(bboxAround(pos), pos);
  }, [pos, osmOn]); // eslint-disable-line
  useEffect(() => { if (osmOn && nav?.route && nav.route.distance < 400000) { osmBusy.current = 0; loadOsm(bboxOfRoute(nav.route.coords), osmHaz.at || pos); } }, [nav?.route]); // eslint-disable-line

  // only draw markers that are near (thousands of markers would slow the phone)
  const [focusId, setFocusId] = useState(null); // admin list: the report being opened is always drawn
  const gridKey = pos ? `${pos[0].toFixed(2)},${pos[1].toFixed(2)}` : '';
  const [viewAt, setViewAt] = useState(null); // centre of the map the user is looking at
  const viewKey = viewAt ? `${viewAt[0].toFixed(2)},${viewAt[1].toFixed(2)}` : '';
  // v43: also around the place the map is showing (panned away, or no GPS fix yet, e.g. a fresh install of the Android app)
  const osmViewAreas = useRef([]); // centres already loaded this session
  useEffect(() => {
    if (!osmOn || !viewAt) return;
    const here = pos || null;
    if (here && haversine(here, viewAt) < 8000) return; // the GPS effect above covers it
    if (osmViewAreas.current.some((c) => haversine(c, viewAt) < 8000)) return;
    const t = setTimeout(() => {
      if (Date.now() - osmBusy.current < 45000) return; // busy: try again on the next map move
      osmViewAreas.current = [...osmViewAreas.current.slice(-30), viewAt];
      loadOsm(bboxAround(viewAt), osmHaz.at || viewAt);
    }, 1200); // wait until the map stops moving
    return () => clearTimeout(t);
  }, [viewKey, osmOn]); // eslint-disable-line
  const visibleReports = useMemo(() => {
    const here = pos || DEFAULT_CENTER;
    const near = (r) => haversine(here, r.pos) < 15000 || (viewAt && haversine(viewAt, r.pos) < 15000) || r.id === focusId;
    return liveReports.filter(near).slice(0, 800);
  }, [liveReports, gridKey, viewKey, focusId]); // eslint-disable-line

  // traffic: 200 m of the road painted red (100 m each side of the report, following the road)
  const trafficLines = useRef(new Map()); // report id -> coords
  const [trafficTick, setTrafficTick] = useState(0);
  useEffect(() => {
    const items = visibleReports.filter((r) => r.type === 'traffic');
    const keep = new Set(items.map((r) => r.id));
    for (const id of trafficLines.current.keys()) if (!keep.has(id)) trafficLines.current.delete(id);
    items.forEach((r) => {
      if (trafficLines.current.has(r.id)) return;
      trafficLines.current.set(r.id, []); // working on it
      const route = nav?.route;
      if (route) { // on my route: use the route itself
        const sn = snapToLine(r.pos, route.coords, route.cum);
        if (sn.dist < 25) { trafficLines.current.set(r.id, sliceLine(route.coords, route.cum, sn.along - 500, sn.along + 500)); setTrafficTick((t) => t + 1); return; }
      }
      roadAround(r.pos, 500).then((c) => { if (trafficLines.current.has(r.id)) { trafficLines.current.set(r.id, c); setTrafficTick((t) => t + 1); } }).catch(() => trafficLines.current.delete(r.id));
    });
    M.current?.setTraffic([...trafficLines.current.values()]);
  }, [visibleReports, trafficTick]); // eslint-disable-line

  // reports
  useEffect(() => {
    M.current?.setReports(visibleReports, (r) => {
      const t = reportById[r.type];
      const mins = Math.round((Date.now() - r.t) / 60000);
      return {
        html: r.type === 'traffic'
          ? `<div class="kw-traf"><span class="kw-traf-ring"></span>${TRAFFIC_SVG}</div>`
          : r.type === 'camera'
          ? `<div class="kw-cam2"><div class="kw-cam2-pin"></div>${CAM_SVG}${r.limit ? `<span class="kw-cam2-lim">${r.limit}</span>` : ''}</div>`
          : `<div class="kw-report ${r.type === 'bump' ? 'kw-bump' : ''} ${r.type === 'checkpoint' ? 'kw-fill' : ''}" style="--c:${t?.color || '#f59e0b'}">${r.type === 'crash' ? crashSvg('#ef4444', '#fff', 32) : t?.glyph || '⚠️'}</div>`,
        popup: `<div class="kw-pop"><b>${t?.label || ''}${r.limit ? ` · ${r.limit} km/h` : ''}</b>${r.sub ? `<span>${r.sub}</span>` : ''}<small>${r.source === 'cloud' ? `${mins < 1 ? 'ئێستا' : mins < 120 ? `${mins} خولەک لەمەوبەر` : 'هاوبەش'} · 👍 ${r.up} · 👎 ${r.down}` : r.source === 'osm' ? 'لە OpenStreetMap' : r.shipped ? 'هەمیشەیی' : PERMANENT.includes(r.type) ? 'دانراوە لەلایەن تۆوە' : mins < 1 ? 'ئێستا' : `${mins} خولەک لەمەوبەر`}${r.up ? ` · 👍 ${r.up}` : ''}</small><div class="kw-pop-actions">${isAdmin ? `${r.type === 'camera' ? `<button class="kw-pop-edit" data-act="limit" data-id="${r.id}" data-type="camera">✏️ گۆڕینی سنووری خێرایی</button>` : ''}<button class="kw-pop-del" data-act="del" data-id="${r.id}" data-type="${r.type}">🗑 سڕینەوە بۆ هەمووان</button>` : ''}<button data-act="up" data-id="${r.id}" data-type="${r.type}">هێشتا هەیە</button><button data-act="gone" data-id="${r.id}" data-type="${r.type}">${PERMANENT.includes(r.type) ? 'لای من بیشارەوە' : 'نەماوە'}</button></div></div>`,
      };
    });
  }, [visibleReports, isAdmin]);
  useEffect(() => {
    const onClick = (e) => {
      const b = e.target.closest?.('.kw-pop-actions button'); if (!b) return;
      const id = b.dataset.id;
      const same = (r) => String(r.id) === id;
      if (b.dataset.act === 'limit') {
        const r = adminRef.current.list.find(same); if (!r) return;
        const v = window.prompt('سنووری خێرایی ئەم کامێرایە (km/h) — 0 بۆ لابردنی سنوور', r.limit || '');
        if (v == null) return;
        const n = parseInt(v, 10);
        if (isNaN(n) || n < 0 || n > 140) { flash('ژمارەیەکی دروست بنووسە (0–140)', 'err'); return; }
        setCameraLimit(r, n).then(() => flash(`سنوور گۆڕدرا بۆ ${n || 'هیچ'} ✓`)).catch(() => flash('نەگۆڕدرا — Rules ی edits دانەنراوە؟', 'err'));
        M.current?.closePopups();
        return;
      }
      if (b.dataset.act === 'del') {
        const r = adminRef.current.list.find(same);
        if (!r || !window.confirm('دڵنیایت؟ بۆ هەموو بەکارهێنەران دەسڕێتەوە.')) return;
        const job = r.source === 'cloud' ? deleteReport(r.fid) : removeHazard(r);
        job.then(() => flash('بۆ هەمووان سڕایەوە ✓')).catch(() => flash('نەسڕایەوە — مۆڵەت نییە یان ئینتەرنێت نییە', 'err'));
        if (r.source !== 'cloud') setReports((rs) => rs.filter((x) => !same(x)));
        M.current?.closePopups();
        return;
      }
      if (id.startsWith('f')) { // shared report: vote for everyone
        const type = b.dataset.type;
        const permanent = PERMANENT.includes(type);
        if (b.dataset.act === 'up' || !permanent) voteReport(id.slice(1), b.dataset.act === 'up' ? 'up' : 'down', b.dataset.act === 'up' && !permanent ? (REPORT_TTL[type] || 6) * 3600e3 : 0).catch(() => {});
        if (b.dataset.act !== 'up') setHidden((h) => [...h, id]);
        flash(b.dataset.act === 'up' ? 'سوپاس! بۆ هەمووان نوێ کرایەوە' : permanent ? 'تەنها لای تۆ شاردرایەوە' : 'سوپاس! دەنگەکەت تۆمار کرا');
      } else if (b.dataset.act === 'up') { setReports((rs) => rs.map((r) => (same(r) ? { ...r, up: (r.up || 0) + 1, t: PERMANENT.includes(r.type) ? r.t : Date.now() } : r))); flash('سوپاس! ڕاپۆرتەکە نوێ کرایەوە'); }
      else { setReports((rs) => rs.filter((r) => !same(r))); if (/^[so]/.test(id)) setHidden((h) => [...h, id]); flash(/^[so]/.test(id) ? 'تەنها لای تۆ شاردرایەوە' : 'ڕاپۆرتەکە لابرا'); }
      M.current?.closePopups();
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [setReports, flash]);

  // camera
  useEffect(() => {
    if (!M.current || !pos || !follow) return;
    if (nav && navView) M.current.followNav(navView.pos, navView.heading, speed, nav.route.mode);
    else if (!nav && sheet === 'home') M.current.followFree(pos, 15, panelH);
  }, [pos, follow, nav, navView, speed, sheet, panelH]);

  // during navigation, snap back to the driver 7 s after the user stops touching the map
  useEffect(() => {
    if (!nav || follow) return;
    const t = setInterval(() => { if (Date.now() - lastTouch.current > 7000) setFollow(true); }, 1000);
    return () => clearInterval(t);
  }, [nav, follow]);

  /* ----- GPS ----- */
  const demoRef = useRef(false);
  demoRef.current = demo;
  const lastFixT = useRef({ p: null, t: 0, v: 0 });
  const handleFix = useCallback((p, gpsHeading, gpsSpeed) => {
    const prev = lastFix.current;
    if (gpsSpeed == null || isNaN(gpsSpeed)) { // some phones never report speed: work it out from the last fixes
      const L = lastFixT.current, now = Date.now();
      if (L.p && now - L.t >= 900) {
        const v = haversine(L.p, p) / ((now - L.t) / 1000);
        L.v = v < 0.7 ? 0 : L.v ? L.v * 0.5 + v * 0.5 : v; // smooth, ignore GPS jitter
        lastFixT.current = { p, t: now, v: L.v };
      } else if (!L.p) lastFixT.current = { p, t: now, v: 0 };
      gpsSpeed = lastFixT.current.v;
    }
    let h = gpsSpeed != null && gpsSpeed > 0.8 ? gpsHeading : null;
    if ((h == null || isNaN(h)) && prev && haversine(prev, p) > 4) h = bearing(prev, p);
    if (h != null && !isNaN(h)) setHeading(h);
    setSpeed(Math.round(gpsSpeed * 3.6));
    if (!prev || haversine(prev, p) > 1.5) lastFix.current = p;
    setPos(p);
  }, []);

  const watchId = useRef(null);
  const startGps = useCallback((recenter = true) => {
    if (!navigator.geolocation) { setGpsState('error'); flash('ئەم وێبگەڕە GPS ـی نییە', 'err'); return; }
    if (recenter) setFollow(true);
    if (watchId.current != null) return;
    setGpsState('asking');
    if (BgGeo) { // Android app: GPS that keeps working in the background / with the phone locked
      watchId.current = 'native';
      let started;
      try { started = BgGeo.addWatcher({
        backgroundTitle: 'Kurd Nakhsha لە کاردایە',
        backgroundMessage: 'ئاگاداری کامێرا و تاسە و ڕێنمایی چالاکە',
        requestPermissions: true, stale: false, distanceFilter: 0,
      }, (loc, err) => {
        if (err) {
          setGpsState(err.code === 'NOT_AUTHORIZED' ? 'denied' : 'error');
          if (err.code === 'NOT_AUTHORIZED') { flash('مۆڵەتی شوێن بدە بە ئەپەکە', 'err'); if (window.confirm('ئەپەکە پێویستی بە شوێنەکەتە. ڕێکخستنەکان بکرێتەوە؟')) BgGeo.openSettings(); }
          return;
        }
        if (!loc) return;
        setGpsState('ok');
        lastFixAt.current = Date.now(); gpsLostSaid.current = false; // the GPS answered: not lost (even if this fix is rough)
        if (loc.accuracy > 80 && lastFix.current) return;
        if (!demoRef.current) handleFix([loc.latitude, loc.longitude], loc.bearing, loc.speed);
      }); } catch (e) { started = Promise.reject(e); }
      Promise.resolve(started).then((id) => { if (watchId.current === 'native') watchId.current = id || 'native'; }).catch((e) => { nativeDiag.err = String(e?.message || e || 'error').slice(0, 60); watchId.current = null; startGpsWeb(); });
      return;
    }
    startGpsWeb();
  }, [handleFix, flash]); // eslint-disable-line
  function startGpsWeb() { // the browser's own GPS (website, or if the Android plugin failed)
    if (watchId.current != null) return;
    watchId.current = navigator.geolocation.watchPosition(
      (p) => {
        setGpsState('ok');
        // a very rough fix (tunnel, between tall buildings) would throw the car off the route: wait for a better one
        lastFixAt.current = Date.now(); gpsLostSaid.current = false; // the GPS answered: not lost (even if this fix is rough)
        if (p.coords.accuracy > 80 && lastFix.current) return;
        if (!demoRef.current) handleFix([p.coords.latitude, p.coords.longitude], p.coords.heading, p.coords.speed);
      },
      (e) => { setGpsState(e.code === 1 ? 'denied' : 'error'); if (e.code === 1) { navigator.geolocation.clearWatch(watchId.current); watchId.current = null; } flash(e.code === 1 ? 'مۆڵەتی شوێن بدە بە ئەپەکە (Settings › Location)' : 'GPS وەڵام نادات…', 'err'); },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
    );
  }
  // Android 13+: the app must ask for notifications itself (the GPS prompt only asks for location).
  // Without it the "Kurd Nakhsha is running" notice is hidden and the phone may stop the app in the background.
  const notifAsked = useRef(false);
  useEffect(() => {
    if (!NATIVE || gpsState !== 'ok' || notifAsked.current) return;
    notifAsked.current = true;
    const t = setTimeout(() => {
      const LN = nativePlugin('LocalNotifications');
      if (LN) { // app 1.2+: real Android permission prompt
        try { Promise.resolve(LN.checkPermissions()).then((r) => { if (r?.display !== 'granted') return LN.requestPermissions(); }).catch(() => {}); } catch { /* ignore */ }
        return;
      }
      // app 1.1: no prompt available, so offer to open the app's settings once
      try { if (localStorage.getItem('kw-notif-hint')) return; localStorage.setItem('kw-notif-hint', '1'); } catch { /* ignore */ }
      if (BgGeo && window.confirm('بۆ ئەوەی ئەپەکە لە پشتەوە کار بکات و جەرەسی کامێرا لێبدات، Notification چالاک بکە.\n\nڕێکخستنەکانی ئەپەکە بکرێتەوە؟ (Notifications ← Allow)')) {
        try { Promise.resolve(BgGeo.openSettings()).catch(() => {}); } catch { /* ignore */ }
      }
    }, 2500);
    return () => clearTimeout(t);
  }, [gpsState]); // eslint-disable-line

  // remember where the user is, so next time the map opens in their own city (Baghdad, Erbil, Basra…)
  const savedPos = useRef(DEFAULT_CENTER);
  useEffect(() => {
    if (!pos || haversine(pos, savedPos.current) < 500) return;
    savedPos.current = pos;
    try { localStorage.setItem('kw-last-pos', JSON.stringify([+pos[0].toFixed(4), +pos[1].toFixed(4)])); } catch { /* ignore */ }
  }, [pos]);

  const lastMoveAt = useRef(Date.now());
  useEffect(() => { if (speed >= 5) lastMoveAt.current = Date.now(); }, [speed]);
  const navNow = useRef(null); navNow.current = nav;
  useEffect(() => {
    if (!BgGeo) return;
    const t = setInterval(() => {
      const idle = document.visibilityState === 'hidden' && !navNow.current && Date.now() - lastMoveAt.current > 15 * 60000;
      if (idle && watchId.current && watchId.current !== 'native') { try { Promise.resolve(BgGeo.removeWatcher({ id: watchId.current })).catch(() => {}); } catch { /* ignore */ } watchId.current = null; setGpsState('idle'); }
    }, 60000);
    const back = () => { if (document.visibilityState === 'visible' && watchId.current == null) { lastMoveAt.current = Date.now(); startGps(false); } };
    document.addEventListener('visibilitychange', back);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', back); };
  }, []); // eslint-disable-line
  useEffect(() => { startGps(false); return () => { if (watchId.current != null) navigator.geolocation.clearWatch(watchId.current); }; }, []); // eslint-disable-line

  // ----- self-update: when a new version is published, open phones load it by themselves -----
  // (never in the middle of a navigation: it waits until the trip ends)
  const [newVer, setNewVer] = useState(null);
  // v44: the Android app itself (the APK) — which build is installed, and which is the newest
  const apkNewest = LATEST_APK_BUILD;
  const [apkMine, setApkMine] = useState(null); // { version, build }
  useEffect(() => {
    if (!NATIVE) return;
    const A = window.Capacitor.isPluginAvailable?.('App') ? nativePlugin('App') : null;
    if (!A?.getInfo) { setApkMine({ version: '?', build: 0 }); return; } // very old app: no way to ask, so it is older than 1.3
    Promise.resolve(A.getInfo()).then((i) => setApkMine({ version: String(i?.version || '?'), build: +i?.build || 0 })).catch(() => setApkMine({ version: '?', build: 0 }));
  }, []);
  const [apkSkip, setApkSkip] = useStored('kw-apk-skip', 0);
  const apkOld = NATIVE && apkMine && apkNewest > 0 && apkMine.build < apkNewest && apkSkip !== apkNewest;
  // opens the download page in Chrome (an http:// link leaves the app; the site sends it on to https)
  const openApkDownload = () => { location.href = 'http://kurdwaze-barzan.vercel.app/download.html'; };
  useEffect(() => {
    let stop = false;
    const check = async () => {
      if (stop || document.hidden) return;
      try {
        const r = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!r.ok) return;
        const { v } = await r.json();
        if (v && String(v) !== APP_VERSION) setNewVer(String(v));
      } catch { /* offline: try later */ }
    };
    const t0 = setTimeout(check, 8000);
    const iv = setInterval(check, 10 * 60 * 1000);
    const onVis = () => { if (!document.hidden) check(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { stop = true; clearTimeout(t0); clearInterval(iv); document.removeEventListener('visibilitychange', onVis); };
  }, []);
  useEffect(() => {
    if (!newVer || nav) return;
    let done = null;
    try { done = sessionStorage.getItem('kw-updated-to'); } catch { /* blocked */ }
    if (done === newVer) return; // already reloaded once for this version: don't loop
    try { sessionStorage.setItem('kw-updated-to', newVer); } catch { /* blocked */ }
    flash('وەشانی نوێ هات — نوێ دەبێتەوە…');
    const t = setTimeout(() => location.reload(), 1500);
    return () => clearTimeout(t);
  }, [newVer, nav]); // eslint-disable-line

  // keep the screen awake while navigating
  // (Wake Lock where the phone supports it, otherwise a tiny silent looping video, which also keeps the screen on in the Android app)
  useEffect(() => {
    if (!nav) return;
    let lock = null, video = null, alive = true;
    const useVideo = () => {
      if (video) return;
      video = document.createElement('video');
      Object.assign(video, { src: '/keepawake.mp4', muted: true, loop: true, playsInline: true });
      video.setAttribute('playsinline', ''); video.setAttribute('muted', '');
      video.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:0;top:0';
      document.body.appendChild(video);
      video.play().catch(() => {});
    };
    const grab = () => {
      if (!alive || document.visibilityState !== 'visible') return;
      if (navigator.wakeLock) navigator.wakeLock.request('screen').then((l) => { lock = l; }).catch(useVideo);
      else useVideo();
      if (video) video.play().catch(() => {});
    };
    grab();
    document.addEventListener('visibilitychange', grab); // the lock is dropped when the app is hidden: take it again on return
    return () => { alive = false; document.removeEventListener('visibilitychange', grab); lock?.release?.(); if (video) { video.pause(); video.remove(); } };
  }, [!!nav]); // eslint-disable-line

  /* ----- search ----- */
  useEffect(() => {
    if (sheet !== 'search') return;
    const q = query.trim();
    if (q.length < 2) { setResults([]); return; }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        const found = await searchPlaces(q, pos || M.current?.getCenter(), ctrl.signal);
        const qs = skel(q);
        const mine = [places.home && { ...places.home, name: 'ماڵ', address: places.home.name }, places.work && { ...places.work, name: 'کار', address: places.work.name }, ...recents]
          .filter((x) => x && qs && [x.name, x.address].some((t) => skel(t).includes(qs)))
          .map((x, i) => ({ ...x, id: `mine${i}`, mine: true }));
        setResults([...mine, ...found.filter((f) => !mine.some((m) => haversine(m.pos, f.pos) < 60))]);
      }
      catch (e) { if (e.name !== 'AbortError') flash(navigator.onLine === false ? 'ئینتەرنێت نییە — پەیوەندییەکەت بپشکنە' : 'سێرڤەری گەڕان سەرقاڵە، چەند چرکەیەکی تر دووبارە هەوڵ بدەرەوە', 'err'); }
      finally { setSearching(false); }
    }, 450);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [query, sheet]); // eslint-disable-line

  // voice search: record a few seconds, send to /api/stt (Google, Sorani ckb-IQ); fall back to the phone's own recogniser
  const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
  // Sorani voice search needs the Google key on Vercel; without it the microphone would only fail, so it is hidden
  const [sttOn, setSttOn] = useState(false);
  useEffect(() => { fetch('/api/stt').then((r) => (r.ok ? r.json() : {})).then((d) => setSttOn(!!d.on)).catch(() => {}); }, []);
  const recRef = useRef(null);
  const browserVoice = () => {
    if (!SR) { flash('ئەم مۆبایلە گەڕانی دەنگی پشتگیری ناکات', 'err'); return; }
    const rec = new SR();
    rec.lang = 'ckb-IQ'; rec.interimResults = false; rec.maxAlternatives = 1;
    rec.onresult = (e) => { setQuery(e.results[0][0].transcript); setSheet('search'); };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    setListening(true); setSheet('search');
    try { rec.start(); } catch { setListening(false); }
  };
  const voiceSearch = async () => {
    if (recRef.current) { recRef.current.stop(); return; } // second tap = done talking
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return browserVoice();
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch { flash('مۆڵەتی مایکرۆفۆن بدە', 'err'); return; }
    const mime = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported?.(m)) || '';
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      recRef.current = null;
      const blob = new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' });
      setSearching(true);
      try {
        const r = await fetch('/api/stt', { method: 'POST', headers: { 'Content-Type': blob.type || 'audio/webm' }, body: blob });
        if (r.status === 501 || r.status === 404) { setListening(false); setSearching(false); return browserVoice(); } // not set up yet
        const d = await r.json();
        if (d.text) setQuery(d.text);
        else flash(r.ok ? 'هیچ وشەیەک نەناسرایەوە، دووبارە هەوڵ بدەرەوە' : 'کێشە لە ناسینەوەی دەنگ', 'err');
      } catch { flash('کێشەی ئینتەرنێت هەیە', 'err'); }
      setListening(false); setSearching(false);
    };
    recRef.current = rec;
    setListening(true); setSheet('search'); setQuery('');
    rec.start();
    setTimeout(() => { if (recRef.current === rec && rec.state === 'recording') rec.stop(); }, 6000);
  };

  // places saved earlier with no name ("…"): look the name up once
  useEffect(() => {
    ['home', 'work'].forEach((k) => {
      const p = places[k];
      if (p && (!p.name || p.name === '…')) reverseGeocode(p.pos).then((info) => setPlaces((ps) => (ps[k] && ps[k].pos === p.pos ? { ...ps, [k]: { ...ps[k], ...info, pos: p.pos } } : ps)));
    });
  }, []); // eslint-disable-line

  const removeRecent = (i) => setRecents((rs) => rs.filter((_, k) => k !== i));

  const openPlace = (p) => {
    if (savingFor) {
      setPlaces((ps) => ({ ...ps, [savingFor]: p }));
      flash(savingFor === 'home' ? 'ماڵ پاشەکەوت کرا' : 'شوێنی کار پاشەکەوت کرا');
      setSavingFor(null); setSheet('home'); setQuery(''); return;
    }
    setPlace(p); setRouteSets({ car: null, foot: null }); setSheet('place'); setQuery('');
    M.current?.flyTo(p.pos, 16);
  };

  /* ----- routing ----- */
  const getOrigin = () => pos || M.current?.getCenter() || DEFAULT_CENTER;
  const planRoute = async (p = place) => {
    if (!p) return;
    if (!pos) flash('GPS نەدۆزرایەوە — ڕێگا لە ناوەڕاستی نەخشەوە حیساب دەکرێت', 'warn');
    setPlace(p); setRouteIdx(0); setSheet('routes'); setFollow(false);
    setRouteSets({ car: 'loading', foot: 'loading' });
    const from = getOrigin();
    setRecents((old) => [{ name: p.name, address: p.address, pos: p.pos }, ...old.filter((x) => haversine(x.pos, p.pos) > 30)].slice(0, 8));
    ['car', 'foot'].forEach((m) => {
      fetchRoutes(from, p.pos, m, vehicle)
        .then((rs) => setRouteSets((s) => ({ ...s, [m]: rs })))
        .catch(() => setRouteSets((s) => ({ ...s, [m]: 'error' })));
    });
  };
  useEffect(() => { setRouteIdx(0); }, [mode]);

  const startNav = (withDemo = false) => {
    const route = routes[routeIdx]; if (!route) return;
    spoken.current = {}; alerted.current = {}; passTrack.current = {};
    setNav({ route, along: 0, hint: 0, stepIdx: 1, offCount: 0, offDist: 0, startedAt: Date.now() });
    setFollow(true); setSheet('nav'); setDemo(withDemo);
    if (withDemo) { lastFix.current = null; handleFix(route.coords[0], bearing(route.coords[0], route.coords[Math.min(3, route.coords.length - 1)]), 0); }
    primeAudio();
    setTimeout(() => {
      if (!voiceOn) return;
      say(['start']);
      const first = route.steps[1];
      if (!first) return;
      const toNext = first.along;
      const t = matchingClip(toNext);
      const key = `${route.id}-1-${route.distance}`;
      if (t && toNext > MODES[route.mode].near * 1.3 && toNext <= (route.mode === 'car' ? 1050 : 350)) {
        say([distKey(t), ...maneuverKeys(first)]);
        spoken.current[key + 'f'] = 1;
        if (t <= 150) spoken.current[key + 'n'] = 1; // already told, don't repeat right away
      }
    }, 1400);
  };
  // a location someone sent: open it on the map (asks first if a trip is running)
  const lastIncoming = useRef('');
  const openIncoming = async (url) => {
    if (!url || url === lastIncoming.current) return;
    lastIncoming.current = url;
    let r = parseLocation(url);
    if (!r && /^https?:\/\/(maps\.app\.goo\.gl|goo\.gl|g\.co)\//i.test(url)) { // short Google link: ask our server where it leads
      try { const d = await (await fetch(`/api/resolve?u=${encodeURIComponent(url)}`)).json(); r = d.lat != null ? { pos: [d.lat, d.lng], label: '' } : parseLocation(d.url); } catch { /* offline */ }
    }
    if (!r) { flash('ئەم لۆکەیشنە نەناسرایەوە', 'err'); return; }
    if (navNow.current) { if (!window.confirm('ڕێنیشاندان بوەستێت و ئەم شوێنە بکرێتەوە؟')) return; stopNav(); }
    if (r.query) { setQuery(r.query); setSheet('search'); return; }
    const p = r.pos;
    setPlace({ name: r.label || '…', address: '', pos: p }); setRouteSets({ car: null, foot: null }); setSheet('place'); setFollow(false);
    setTimeout(() => M.current?.flyTo(p, 16), 300);
    if (!r.label) reverseGeocode(p).then((info) => setPlace((cur) => (cur && cur.pos === p ? { ...info, pos: p } : cur)));
    else reverseGeocode(p).then((info) => setPlace((cur) => (cur && cur.pos === p ? { ...cur, address: info.address } : cur)));
  };
  const incomingRef = useRef(openIncoming); incomingRef.current = openIncoming;
  useEffect(() => {
    // website link: kurdwaze-barzan.vercel.app/?at=lat,lng&n=name  (or ?q=… / ?loc=…)
    if (/[?&](at|q|loc)=/.test(location.search)) {
      const url = location.href;
      setTimeout(() => incomingRef.current(url), 900);
      try { history.replaceState(history.state, '', location.pathname + (/[?&]admin\b/.test(location.search) ? '?admin' : '')); } catch { /* ignore */ }
    }
    // Android app opened from a shared location (geo:, Google Maps link, our link)
    const AppP = nativePlugin('App');
    if (!AppP) return;
    try { Promise.resolve(AppP.getLaunchUrl?.()).then((d) => d?.url && setTimeout(() => incomingRef.current(d.url), 900)).catch(() => {}); } catch { /* ignore */ }
    let h = null;
    try { h = AppP.addListener('appUrlOpen', (e) => incomingRef.current(e?.url)); } catch { /* ignore */ }
    return () => { if (h) Promise.resolve(h).then((x) => x?.remove?.()).catch(() => {}); };
  }, []); // eslint-disable-line

  const stopNav = () => {
    setNav(null); setDemo(false); setRouteSets({ car: null, foot: null }); setPlace(null); setSheet('home'); setFollow(true);
    stopVoice(); M.current?.resetView();
  };

  // GPS lost while driving: say it once, so the driver knows why the voice went quiet
  useEffect(() => {
    if (!nav || demo) return;
    const id = setInterval(() => {
      const driving = Date.now() - lastMoveAt.current < 30000; // was moving in the last 30 s
      if (driving && lastFixAt.current && Date.now() - lastFixAt.current > 20000 && !gpsLostSaid.current) {
        gpsLostSaid.current = true;
        flash('پەیوەندی GPS پچڕا — چاوەڕێ بکە…', 'warn');
        speak(['gps_lost'], voiceOn);
      }
    }, 3000);
    return () => clearInterval(id);
  }, [!!nav, demo, voiceOn]); // eslint-disable-line

  // demo drive along the route
  useEffect(() => {
    if (!demo || !nav) return;
    const r = nav.route; let d = nav.along || 0; const v = r.mode === 'foot' ? 1.6 : 12.5; // m/s
    const id = setInterval(() => {
      d += v;
      const { p } = pointAlong(r.coords, r.cum, d);
      handleFix(p, bearing(p, pointAlong(r.coords, r.cum, d + 15).p), v);
    }, 1000);
    return () => clearInterval(id);
  }, [demo, nav?.route]); // eslint-disable-line

  // progress, voice, off-route, arrival
  useEffect(() => {
    if (!nav || !pos) return;
    const r = nav.route; const cfg = MODES[r.mode];
    const snap = snapToLine(pos, r.coords, r.cum, nav.hint);
    const remaining = r.distance - snap.along;
    if (haversine(pos, r.coords[r.coords.length - 1]) < cfg.arrive || remaining < cfg.arrive * 0.7) {
      speak(['arrive'], voiceOn);
      setNav(null); setDemo(false); setSheet('arrived'); M.current?.resetView(); return;
    }
    if (snap.dist > cfg.offRoute && !demo) {
      const off = nav.offCount + 1;
      if (off >= 3 && Date.now() - lastReroute.current > 12000) {
        lastReroute.current = Date.now();
        flash('ڕێگای نوێ دەدۆزرێتەوە…', 'warn'); speak(['rerouting'], voiceOn);
        fetchRoutes(pos, r.coords[r.coords.length - 1], r.mode, r.truck ? 'truck' : vehicle).then((rs) => { setNav((n) => n && { ...n, route: rs[0], along: 0, hint: 0, stepIdx: 1, offCount: 0, offDist: 0 }); }).catch(() => {});
      }
      setNav((n) => n && { ...n, offCount: off, offDist: snap.dist });
      return;
    }
    let stepIdx = r.steps.findIndex((s, i) => i > 0 && s.along > snap.along + 5);
    if (stepIdx < 0) stepIdx = r.steps.length - 1;
    const next = r.steps[stepIdx];
    const toNext = next.along - snap.along;
    // keyed by the place of the turn, so a re-route never repeats something already said
    const stepKey = (st, i) => (st.maneuver?.location ? `${st.maneuver.location[0].toFixed(4)},${st.maneuver.location[1].toFixed(4)}` : `${r.id}-${i}`);
    const key = stepKey(next, stepIdx);
    const isArrive = next.maneuver?.type === 'arrive';
    // "after N metres" is spoken when the real distance reaches N, so the voice and the banner agree
    if (Date.now() - nav.startedAt < 1500) { setNav((n) => n && { ...n, along: Math.max(n.along, snap.along), hint: snap.index, stepIdx, offDist: snap.dist }); return; } // greeting first
    const ladder = usableDist(r.mode === 'car' ? (speed > 70 ? [1000, 500, 300, 200] : [500, 300, 200, 150]) : [200, 100]);
    if (isArrive) { // only one calm prompt near the end; "you have arrived" is said on arrival
      if (toNext <= (r.mode === 'car' ? 400 : 80) && !spoken.current[key + 'a']) { spoken.current[key + 'a'] = 1; speak(['arrive_soon'], voiceOn); }
    } else if (!spoken.current[key + 'f'] && toNext > cfg.near * 1.6) {
      if (spoken.current[key + 't'] == null) spoken.current[key + 't'] = ladder.find((t) => t <= toNext + 15) || 0;
      const t = spoken.current[key + 't'];
      if (t && toNext <= t + 12) {
        spoken.current[key + 'f'] = 1;
        speak([distKey(t), ...maneuverKeys(next)], voiceOn);
        if (t <= 150) spoken.current[key + 'n'] = 1;
      }
    }
    if (!isArrive && toNext <= cfg.near && !spoken.current[key + 'n']) {
      spoken.current[key + 'n'] = 1;
      const after = r.steps[stepIdx + 1];
      const chain = after && after.maneuver?.type !== 'arrive' && after.along - next.along < 200;
      if (chain) spoken.current[stepKey(after, stepIdx + 1) + 'f'] = 1; // "…then turn left" already said: no "after 150 m turn left" right after it
      speak([...maneuverKeys(next), ...(chain ? ['then', ...maneuverKeys(after)] : [])], voiceOn);
    }
    setNav((n) => n && { ...n, along: Math.max(n.along > snap.along + 60 ? snap.along : Math.max(n.along, snap.along), 0), hint: snap.index, stepIdx, offCount: 0, offDist: snap.dist });
  }, [pos]); // eslint-disable-line

  /* ----- reporting ----- */
  const adminRef = useRef({ list: [] });
  adminRef.current.list = liveReports;
  const [reportSub, setReportSub] = useState('');
  const [reportLimit, setReportLimit] = useState(null);
  const chooseType = (t) => { setReportType(t); setReportSub(reportById[t].subs[0] || ''); setReportLimit(t === 'camera' ? 60 : null); };
  const submitReport = (type, sub, limit, at) => {
    const where = at || navView?.pos || pos || M.current?.getCenter() || DEFAULT_CENTER;
    const item = { id: Date.now(), type, sub, pos: where, t: Date.now(), up: 0 };
    if (type === 'camera' && limit) item.limit = limit;
    if (cloud.on) {
      const ttlMs = PERMANENT.includes(type) ? 10 * 365 * 864e5 : (REPORT_TTL[type] || 6) * 3600e3;
      addReport({ type, sub, limit: item.limit, pos: where, ttlMs }).catch(() => { setReports((rs) => [item, ...rs]); flash('نەنێردرا بۆ هەمووان — تەنها لەسەر ئەم مۆبایلە پاشەکەوت کرا', 'warn'); });
    } else setReports((rs) => [item, ...rs]);
    alerted.current[item.id] = 1; // don't alarm for the thing you just added
    justAdded.current = { pos: where, t: Date.now() };
    setReportType(null); setSheet(nav ? 'nav' : 'home');
    flash(`${reportById[type].label} دانرا — سوپاس!`);
  };
  const startPick = () => {
    setSheet('pick'); setFollow(false);
    if (pos) M.current?.flyTo(pos, 17);
  };
  const confirmPick = () => submitReport(reportType, reportSub, reportLimit, M.current?.getCenter());

  // ----- proximity alerts: chime + voice for what is AHEAD (with or without a route) -----
  // v45: warn earlier at speed (≈16 s before, 300–700 m), only for things in front of the car,
  // never once they are passed, and drop a queued warning if the car passed before it could play
  const [nearAlert, setNearAlert] = useState(null);
  const passTrack = useRef({}); // id -> { last, min, passed }
  useEffect(() => {
    if (!pos) return;
    const moving = !!nav || demo || speed >= 8;
    const alertDist = Math.max(ALERT_RADIUS, Math.min(700, (speed / 3.6) * 16));
    const r = nav?.route;
    const snap = r ? snapToLine(pos, r.coords, r.cum, nav.hint) : null;
    const onRoute = r && snap.dist < 60;
    let closest = null;
    for (const rep of liveReports) {
      const d = haversine(pos, rep.pos);
      if (d > 1200) { delete alerted.current[rep.id]; delete alerted.current[rep.id + 's']; delete passTrack.current[rep.id]; continue; }
      const tr = passTrack.current[rep.id] || (passTrack.current[rep.id] = { last: null, min: d, passed: false });
      const last = tr.last;
      tr.last = d;
      if (d < tr.min) tr.min = d;
      // passed: we came close and are now moving away again
      if (!tr.passed && tr.min < 80 && d > tr.min + 30) tr.passed = true;
      if (tr.passed || !moving) continue;
      let ahead = null;
      if (onRoute) {
        const rs = snapToLine(rep.pos, r.coords, r.cum, snap.index);
        const a = rs.along - snap.along;
        if (rs.dist < 35 && a > 0) ahead = a;
        else if (rs.dist < 35 && a < -15 && d < 200) tr.passed = true; // already behind us on the route
      } else {
        const diff = Math.abs(((bearing(pos, rep.pos) - heading + 540) % 360) - 180);
        const along = d * Math.cos((diff * Math.PI) / 180);
        const cross = Math.abs(d * Math.sin((diff * Math.PI) / 180));
        if (diff > 110 && d < 150 && speed >= 15) tr.passed = true; // it is behind the car
        else if (diff < 40 && along > 10 && cross < Math.max(60, along * 0.4) && (last == null || d < last + 3)) ahead = d;
      }
      if (ahead == null || ahead > alertDist) continue;
      if (!closest || ahead < closest.dist) closest = { rep, dist: ahead };
      const stillAhead = () => !passTrack.current[rep.id]?.passed;
      if (!alerted.current[rep.id]) {
        alerted.current[rep.id] = 1;
        if (justAdded.current && Date.now() - justAdded.current.t < 120000 && haversine(justAdded.current.pos, rep.pos) < 30) continue;
        // several bumps in a row: one bell is enough
        if (rep.type === 'bump') { const quiet = Date.now() - lastBumpBell.current < 15000; lastBumpBell.current = Date.now(); if (quiet) continue; }
        const t = reportById[rep.type];
        flash(`${t.label}${rep.limit ? ` (${rep.limit})` : ''} لە ${fmtDist(ahead)} ی پێشەوە`, 'warn');
        navigator.vibrate?.([120, 80, 120]);
        if (voiceOn) say([`alert_${rep.type}`], { chime: rep.type === 'camera' ? 'camera' : rep.type === 'bump' ? 'bump' : 'default', valid: stillAhead });
      }
      if (rep.type === 'camera' && rep.limit && speed > rep.limit + 5 && !alerted.current[rep.id + 's']) {
        alerted.current[rep.id + 's'] = 1;
        if (voiceOn) say(['speeding'], { chime: 'camera', valid: stillAhead });
      }
    }
    setNearAlert(closest ? { type: closest.rep.type, dist: closest.dist, limit: closest.rep.limit } : null);
  }, [pos]); // eslint-disable-line

  // unlock sound on the first tap anywhere (phones block audio until then)
  useEffect(() => {
    const unlock = () => primeAudio();
    document.addEventListener('pointerdown', unlock, { once: true });
    return () => document.removeEventListener('pointerdown', unlock);
  }, []);

  // ----- speed limit of the road I'm on -----
  const [roadLimits, setRoadLimits] = useState({ at: null, ways: [] });
  const limitBusy = useRef(0);
  useEffect(() => {
    if (!pos || !(nav || speed >= 5)) return;
    if (roadLimits.at && haversine(roadLimits.at, pos) < 900) return;
    if (Date.now() - limitBusy.current < 20000) return;
    limitBusy.current = Date.now();
    fetchRoadLimits(pos).then((ways) => setRoadLimits({ at: pos, ways })).catch(() => {});
  }, [pos]); // eslint-disable-line
  const roadLimit = useMemo(() => {
    if (!pos || !roadLimits.ways.length) return null;
    let best = null;
    for (const w of roadLimits.ways) { const sn = snapToLine(pos, w.coords, w.cum); if (sn.dist < 22 && (!best || sn.dist < best.d)) best = { d: sn.dist, limit: w.limit }; }
    return best?.limit || null;
  }, [pos, roadLimits]);
  const overCount = useRef(0);
  const lastSpeedWarn = useRef(0);
  useEffect(() => {
    if (!roadLimit || !speed) { overCount.current = 0; return; }
    if (speed > roadLimit + 5) overCount.current++; else overCount.current = 0;
    if (overCount.current >= 3 && Date.now() - lastSpeedWarn.current > 60000) {
      lastSpeedWarn.current = Date.now();
      navigator.vibrate?.([200, 100, 200]);
      if (voiceOn) say(['speeding'], { chime: 'default' });
    }
  }, [speed, roadLimit]); // eslint-disable-line
  const shownLimit = nearAlert?.limit || roadLimit;

  // ----- nearby categories -----
  const [catBusy, setCatBusy] = useState(null);
  const searchCategory = async (cat) => {
    const at = pos || M.current?.getCenter() || DEFAULT_CENTER;
    setCatBusy(cat.id); setQuery('');
    try {
      const items = await fetchNearby(cat, at);
      setResults(items);
      if (!items.length) flash(`هیچ ${cat.label}یەک لە نزیکەوە نەدۆزرایەوە`, 'warn');
    } catch { flash(navigator.onLine === false ? 'ئینتەرنێت نییە — پەیوەندییەکەت بپشکنە' : 'سێرڤەری نەخشە سەرقاڵە، دووبارە هەوڵ بدەرەوە', 'err'); }
    setCatBusy(null);
  };

  // ----- install as an app on the phone (Add to Home screen) -----
  const [installEvt, setInstallEvt] = useState(null);
  const standalone = typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone);
  useEffect(() => {
    const h = (e) => { e.preventDefault(); setInstallEvt(e); };
    window.addEventListener('beforeinstallprompt', h);
    window.addEventListener('appinstalled', () => { setInstallEvt(null); flash('ئەپەکە دامەزرا ✓'); });
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => {});
    return () => window.removeEventListener('beforeinstallprompt', h);
  }, []); // eslint-disable-line
  const installApp = async () => {
    if (/Android/i.test(navigator.userAgent)) { location.href = '/download.html'; return; } // Android: the real app (works with the screen locked)
    if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) { location.href = '/download.html#iphone'; return; } // iPhone: picture guide
    if (installEvt) { installEvt.prompt(); try { await installEvt.userChoice; } catch { /* dismissed */ } setInstallEvt(null); }
    else if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) flash('لە Safari دوگمەی ناردن ⬆️ دابگرە، پاشان «Add to Home Screen»', 'warn');
    else flash('لە مێنیوی Chrome (⋮) «Add to Home screen» یان «Install app» هەڵبژێرە', 'warn');
  };

  const exportHazards = () => {
    const items = liveReports.filter((r) => PERMANENT.includes(r.type) && r.source !== 'osm').map(({ type, sub, limit, pos: p }) => ({ type, sub, ...(limit ? { limit } : {}), pos: [+p[0].toFixed(6), +p[1].toFixed(6)] }));
    if (!items.length) { flash('هێشتا هیچ تاسە یان کامێرایەک دانەنراوە', 'err'); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(items, null, 1)], { type: 'application/json' }));
    a.download = 'hazards.json'; document.body.appendChild(a); a.click(); a.remove();
    flash(`${items.length} تاسە و کامێرا دابەزێنرا`);
  };

  const navInfo = useMemo(() => {
    if (!nav) return null;
    const r = nav.route; const step = r.steps[nav.stepIdx] || r.steps[r.steps.length - 1];
    const remaining = Math.max(0, r.distance - nav.along);
    const remainingSec = r.duration * (remaining / r.distance);
    const then = r.steps[nav.stepIdx + 1];
    const toNext = Math.max(0, step.along - nav.along);
    const far = r.mode === 'car' ? 1000 : 300;
    const isArr = step.maneuver?.type === 'arrive';
    let shown = isArr && toNext > 20 ? { ...step, text: 'دەگەیتە شوێنی مەبەست' } : step;
    if (!isArr && toNext > far + 50) {
      const prev = r.steps[nav.stepIdx - 1];
      const road = prev && streetName(prev);
      shown = { maneuver: { type: 'continue', modifier: 'straight' }, name: '', text: road ? `بەردەوام بە لەسەر \u2068${road}\u2069` : 'ڕاستەوخۆ بڕۆ', icon: 'straight' };
    }
    return { step: shown, toNext, remaining, remainingSec, eta: new Date(Date.now() + remainingSec * 1000), then: shown === step && then && then.maneuver?.type !== 'arrive' && then.along - step.along < 250 ? then : null };
  }, [nav]);

  const showOverview = () => {
    if (!nav) return;
    setFollow(false); lastTouch.current = Date.now();
    M.current?.fitRoutes([nav.route]);
  };
  const shareEta = () => {
    if (!navInfo) return;
    const dest = place?.name || 'شوێنی مەبەست';
    const here = navView?.pos || pos;
    const text = `من بەڕێوەم بۆ ${dest}. کاتژمێر ${fmtClock(navInfo.eta)} دەگەم (${fmtDuration(navInfo.remainingSec)} ماوە).` + (here ? `\nشوێنی ئێستام: ${placeLink(here, 'شوێنی ئێستای هاوڕێکەت')}` : '');
    if (navigator.share) navigator.share({ text }).catch(() => {});
    else { navigator.clipboard?.writeText(text); flash('کۆپی کرا — بینێرە بۆ هاوڕێکەت'); }
  };

  const recenter = () => {
    setFollow(true);
    if (!pos) { startGps(true); return; }
    if (nav && navView) M.current?.followNav(navView.pos, navView.heading, speed, nav.route.mode);
    else M.current?.followFree(pos, 16, panelH);
  };

  /* ----- phone "back" gesture / button: go back inside the app instead of closing it ----- */
  const goBack = () => {
    switch (sheet) {
      case 'search': setSheet('home'); setSavingFor(null); setQuery(''); return true;
      case 'place': setPlace(null); setSheet('home'); return true;
      case 'routes': setRouteSets({ car: null, foot: null }); setSheet(place ? 'place' : 'home'); M.current?.resetView(); return true;
      case 'report': if (reportType) setReportType(null); else setSheet(nav ? 'nav' : 'home'); return true;
      case 'pick': setSheet('report'); return true;
      case 'menu': closeMenu(); return true;
      case 'voice': setSheet('menu'); return true;
      case 'arrived': stopNav(); return true;
      case 'nav': flash('بۆ وەستاندنی ڕێنیشاندان دوگمەی ✕ دابگرە', 'warn'); return true;
      default:
        if (homeMode !== 'normal') { setHomeMode('normal'); return true; }
        return 'exit';
    }
  };
  const backRef = useRef(goBack);
  backRef.current = goBack;
  useEffect(() => {
    // Android app: the phone's back button goes back inside the app; on the main screen it only hides the app
    // (it keeps running, so camera/bump alerts still sound) instead of closing it
    const AppP = nativePlugin('App');
    if (AppP) {
      let h = null;
      try { h = AppP.addListener('backButton', () => { if (backRef.current() === 'exit') { try { AppP.minimizeApp(); } catch { /* ignore */ } } });
      } catch { h = null; }
      if (h) return () => { Promise.resolve(h).then((x) => x?.remove?.()).catch(() => {}); };
    }
    let armed = 0;
    try { history.pushState({ kn: 1 }, ''); } catch { /* ignore */ }
    const onPop = () => {
      const r = backRef.current();
      if (r === 'exit') {
        if (Date.now() - armed < 2000) { history.back(); return; }
        armed = Date.now();
        setToast({ text: 'بۆ داخستنی ئەپ، دووبارە بگەڕێوە', kind: 'warn', t: Date.now() });
      }
      try { history.pushState({ kn: 1 }, ''); } catch { /* ignore */ }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  /* ----- pull down to refresh (lists, menu, search) ----- */
  const [ptr, setPtr] = useState(0);
  useEffect(() => {
    let y0 = null, box = null, d = 0;
    const start = (e) => {
      box = e.target.closest?.('.kw-full-body, .kw-drawer, .kw-ptr-zone');
      if (!box || box.scrollTop > 0 || e.touches.length !== 1) { y0 = null; return; }
      y0 = e.touches[0].clientY; d = 0;
    };
    const move = (e) => {
      if (y0 == null) return;
      d = e.touches[0].clientY - y0;
      if (d > 0 && box.scrollTop <= 0) setPtr(Math.min(130, d * 0.6)); else setPtr(0);
    };
    const end = () => {
      if (y0 != null && d * 0.6 > 85) { setPtr(130); setTimeout(() => window.location.reload(), 250); }
      else setPtr(0);
      y0 = null;
    };
    document.addEventListener('touchstart', start, { passive: true });
    document.addEventListener('touchmove', move, { passive: true });
    document.addEventListener('touchend', end);
    return () => { document.removeEventListener('touchstart', start); document.removeEventListener('touchmove', move); document.removeEventListener('touchend', end); };
  }, []);

  /* ----- refresh itself when a new version is deployed ----- */
  const navRef = useRef(nav); navRef.current = nav;
  const updateReady = useRef(false);
  useEffect(() => {
    const current = document.querySelector('script[type="module"][src*="/assets/"]')?.getAttribute('src');
    if (!current) return; // dev mode
    const check = async () => {
      try {
        const html = await (await fetch(`/?v=${Date.now()}`, { cache: 'no-store' })).text();
        const latest = /<script[^>]+src="([^"]*\/assets\/[^"]+\.js)"/.exec(html)?.[1];
        if (latest && latest !== current) {
          updateReady.current = true;
          if (!navRef.current) window.location.reload();
        }
      } catch { /* offline */ }
    };
    const onVis = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVis);
    const id = setInterval(check, 120000);
    check();
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
  }, []);
  useEffect(() => { if (!nav && updateReady.current) window.location.reload(); }, [nav]);

  /* ---------------- render ---------------- */
  const active = routes[routeIdx];
  const TurnIcon = navInfo ? TURN_ICONS[navInfo.step.icon] || ArrowUp : null;
  const ThenIcon = navInfo?.then ? TURN_ICONS[navInfo.then.icon] || ArrowUp : null;
  const modeTime = (m) => { const s = routeSets[m]; return Array.isArray(s) ? fmtDuration(s[0].duration) : s === 'loading' ? '…' : s === 'error' ? '—' : ''; };

  return (
    <div ref={rootRef} className={`kw ${dark ? 'dark' : ''} sheet-${sheet}`}>
      <div ref={mapEl} className="kw-map" />

      {(sheet === 'home' || sheet === 'place' || sheet === 'routes') && <button className="kw-round kw-menu-btn" onClick={openMenu} aria-label="مێنیو"><Menu size={24} /></button>}

      {navInfo && (
        <div className="kw-banner">
          <div className="kw-banner-main">
            <div className="kw-turn"><TurnIcon size={44} strokeWidth={2.8} /><b>{fmtDist(navInfo.toNext)}</b></div>
            <div className="kw-turn-text"><strong>{navInfo.step.text}</strong>{streetName(navInfo.step) && <small dir="auto">{streetName(navInfo.step)}</small>}</div>
          </div>
          {navInfo.then && <div className="kw-then">پاشان <ThenIcon size={18} /></div>}
        </div>
      )}

      {nearAlert && (sheet === 'home' || sheet === 'nav') && (
        <div className={`kw-near ${nav ? 'in-nav' : ''}`} style={{ '--c': reportById[nearAlert.type]?.color }}>
          <span className="kw-near-ic" dangerouslySetInnerHTML={{ __html: reportById[nearAlert.type]?.glyph || '⚠️' }} />
          <b>{reportById[nearAlert.type]?.label}</b>
          <em>{fmtDist(nearAlert.dist)}</em>
        </div>
      )}

      {sheet === 'pick' && (
        <>
          <div className="kw-pick-cross"><span /></div>
          <div className="kw-pick-top">نەخشەکە بجوڵێنە تا خاچەکە بکەوێتە سەر شوێنی {reportType ? reportById[reportType].label : ''}</div>
          <div className="kw-navbar kw-pick-bar">
            <button className="kw-ghost" onClick={() => setSheet('report')}>پاشگەزبوونەوە</button>
            <button className="kw-go" onClick={confirmPick}><Check size={20} /> لێرە دایبنێ</button>
          </div>
        </>
      )}

      {(sheet === 'home' || sheet === 'nav' || sheet === 'place' || sheet === 'routes') && (
        <>
          <div className="kw-fabs-left">
            {shownLimit && ((nav && nav.route.mode === 'car') || (!nav && speed >= 8)) && <div className="kw-sign big">{shownLimit}</div>}
            {((nav && nav.route.mode === 'car') || (!nav && speed >= 8)) && <div className={`kw-speed ${speed > (shownLimit ? shownLimit + 5 : 120) ? 'over' : ''}`}><b>{speed || 0}</b><small>km/h</small></div>}
            {!nav && <button className={`kw-round kw-sat-btn ${sat ? 'on' : ''}`} onClick={() => { setSat(!sat); flash(sat ? 'نەخشەی ئاسایی' : 'نەخشەی ئاسمانی (ساتەلایت)'); }} aria-label="ساتەلایت"><Layers size={22} /></button>}
            {(!follow || !pos) && <button className="kw-round" onClick={recenter} aria-label="شوێنی من">{gpsState === 'asking' ? <LoaderCircle className="spin" size={24} /> : nav ? <Navigation size={24} /> : <LocateFixed size={24} />}</button>}
          </div>
          {(sheet === 'home' || sheet === 'nav') && (
            <button className="kw-report-fab" onClick={() => { setReportType(null); setSheet('report'); }} aria-label="ڕاپۆرت"><AlertTriangle size={26} strokeWidth={2.4} /></button>
          )}
          {nav && <button className="kw-round kw-voice-btn" onClick={() => { setVoiceOn(!voiceOn); flash(voiceOn ? 'دەنگ کوژایەوە' : 'دەنگ چالاک کرا'); }}>{voiceOn ? <Volume2 size={21} /> : <VolumeX size={21} />}</button>}
        </>
      )}

      {sheet === 'home' && (
        <div className="kw-sheet kw-home">
          <Grab
            onTap={() => setHomeMode(homeMode === 'open' ? 'normal' : 'open')}
            onUp={() => setHomeMode(homeMode === 'mini' ? 'normal' : 'open')}
            onDown={() => setHomeMode(homeMode === 'open' ? 'normal' : 'mini')}
          />
          <div className="kw-searchbar">
            <button className="kw-searchbar-btn" onClick={() => setSheet('search')}><Search size={22} /><span>بۆ کوێ دەچیت؟</span></button>
            {sttOn && <button className="kw-mic" onClick={voiceSearch} aria-label="گەڕانی دەنگی"><Mic size={22} /></button>}
          </div>
          {homeMode !== 'mini' && <div className="kw-shortcuts">
            <Shortcut icon={House} label="ماڵ" place={places.home} onGo={(p) => planRoute({ ...p, name: 'ماڵ' })} onSet={() => { setSavingFor('home'); setSheet('search'); }} />
            <Shortcut icon={Briefcase} label="کار" place={places.work} onGo={(p) => planRoute({ ...p, name: 'کار' })} onSet={() => { setSavingFor('work'); setSheet('search'); }} />
          </div>}
          {homeMode === 'open' && recents.slice(0, 6).map((r, i) => (
            <div key={i} className="kw-row kw-row-del">
              <button className="kw-row-main" onClick={() => planRoute(r)}>
                <span className="kw-row-ic"><Clock size={18} /></span>
                <span className="kw-row-txt"><b>{r.name}</b><small>{r.address}</small></span>
                {pos && <span className="kw-row-dist">{fmtDist(haversine(pos, r.pos))}</span>}
              </button>
              <button className="kw-row-x" onClick={() => removeRecent(i)} aria-label="سڕینەوە"><Trash2 size={18} /></button>
            </div>
          ))}
          {homeMode === 'normal' && recents.length > 0 && <button className="kw-link" onClick={() => setHomeMode('open')}>شوێنە دواییەکان ({recents.length})</button>}
          {homeMode !== 'mini' && recents.length === 0 && <p className="kw-hint">بۆ دیاریکردنی شوێن، پەنجە لەسەر نەخشە ڕابگرە.</p>}
        </div>
      )}

      {sheet === 'search' && (
        <div className="kw-full">
          <div className="kw-full-head">
            <button className="kw-icon" onClick={() => { setSheet('home'); setSavingFor(null); setQuery(''); }} aria-label="گەڕانەوە"><ChevronLeft size={24} style={{ transform: 'scaleX(-1)' }} /></button>
            <div className="kw-input"><Search size={19} /><input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder={listening ? 'قسە بکە… (بۆ تەواوکردن 🎙 دابگرە)' : savingFor ? (savingFor === 'home' ? 'ناونیشانی ماڵ بنووسە' : 'ناونیشانی کار بنووسە') : 'شوێن، شەقام یان شار'} />
              {searching ? <LoaderCircle className="spin" size={18} /> : query ? <button className="kw-icon sm" onClick={() => setQuery('')}><X size={17} /></button> : sttOn ? <button className={`kw-icon sm ${listening ? 'rec' : ''}`} onClick={voiceSearch}><Mic size={18} /></button> : null}
            </div>
          </div>
          <div className="kw-full-body">
            {results.map((r) => (
              <button key={r.id} className="kw-row" onClick={() => openPlace(r)}>
                <span className="kw-row-ic pin">{r.mine ? <Clock size={18} /> : r.emoji ? <span style={{ fontSize: 17 }}>{r.emoji}</span> : <MapPin size={18} />}</span>
                <span className="kw-row-txt"><b>{r.name}</b><small>{r.address}</small></span>
                {pos && <span className="kw-row-dist">{fmtDist(haversine(pos, r.pos))}</span>}
              </button>
            ))}
            {!query && !savingFor && (
              <div className="kw-cats">
                {CATEGORIES.map((c) => (
                  <button key={c.id} className={catBusy === c.id ? 'busy' : ''} onClick={() => searchCategory(c)}><span>{c.emoji}</span>{c.label}</button>
                ))}
              </div>
            )}
            {!query && !savingFor && recents.map((r, i) => (
              <div key={'r' + i} className="kw-row kw-row-del">
                <button className="kw-row-main" onClick={() => openPlace(r)}>
                  <span className="kw-row-ic"><Clock size={18} /></span>
                  <span className="kw-row-txt"><b>{r.name}</b><small>{r.address}</small></span>
                </button>
                <button className="kw-row-x" onClick={() => removeRecent(i)} aria-label="سڕینەوە"><Trash2 size={18} /></button>
              </div>
            ))}
            {query.trim().length >= 2 && !searching && results.length === 0 && <p className="kw-hint">هیچ ئەنجامێک نییە. بە ئینگلیزی یان عەرەبی تاقی بکەرەوە.</p>}
          </div>
        </div>
      )}

      {sheet === 'place' && place && (
        <div className="kw-sheet">
          <Grab onDown={() => goBack()} />
          <div className="kw-place-head">
            <div><h2>{place.name === '…' ? <LoaderCircle className="spin" size={20} /> : place.name}</h2><p>{place.address}</p>{pos && <span className="kw-chip">{fmtDist(haversine(pos, place.pos))} لێرەوە</span>}</div>
            <button className="kw-icon" onClick={() => { setPlace(null); setSheet('home'); }}><X size={20} /></button>
          </div>
          <button className="kw-go" onClick={() => planRoute()}><Navigation size={20} /> ڕێگاکان پیشان بدە</button>
          <div className="kw-actions">
            <button onClick={() => { setPlaces((ps) => ({ ...ps, home: place })); flash('وەک ماڵ پاشەکەوت کرا'); }}><House size={18} />ماڵ</button>
            <button onClick={() => { setPlaces((ps) => ({ ...ps, work: place })); flash('وەک کار پاشەکەوت کرا'); }}><Briefcase size={18} />کار</button>
            <button onClick={() => { const nm = place.name && place.name !== '…' ? place.name : ''; const url = placeLink(place.pos, nm); const text = `📍 ${nm || 'شوێن'}\n${url}`; if (navigator.share) navigator.share({ title: nm || 'Kurd Nakhsha', text }).catch(() => {}); else { navigator.clipboard?.writeText(text); flash('لینک کۆپی کرا — بینێرە بۆ هاوڕێکەت'); } }}><Share2 size={18} />ناردن</button>
          </div>
        </div>
      )}

      {sheet === 'routes' && (
        <div className="kw-sheet">
          <Grab onDown={() => goBack()} />
          <div className="kw-routes-head"><button className="kw-icon" onClick={() => { setRouteSets({ car: null, foot: null }); setSheet(place ? 'place' : 'home'); M.current?.resetView(); }}><X size={20} /></button><div><small>بۆ</small><b>{place?.name}</b></div></div>
          <div className="kw-modes">
            {Object.entries(MODES).map(([k, m]) => (
              <button key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}><m.Icon size={19} /><span>{m.label}</span><b>{modeTime(k)}</b></button>
            ))}
          </div>
          {routesLoading && <div className="kw-loading"><LoaderCircle className="spin" size={22} /> دۆزینەوەی باشترین ڕێگا…</div>}
          {routeSets[mode] === 'error' && <p className="kw-hint">ڕێگا نەدۆزرایەوە. دووبارە هەوڵ بدەرەوە.</p>}
          {routes.map((r, i) => (
            <button key={i} className={`kw-route ${i === routeIdx ? 'on' : ''}`} onClick={() => setRouteIdx(i)}>
              <div className="kw-route-main"><b>{fmtDuration(r.duration)}</b><span>{fmtDist(r.distance)}</span></div>
              <div className="kw-route-sub">{r.truck && <em className="kw-truck-tag">🚚 بارهەڵگر</em>}{r.via ? `ڕێگای ${r.via}` : 'ڕێگای پێشنیارکراو'}{i === 0 && routes.length > 1 && <em>خێراترین</em>}</div>
              <div className="kw-route-eta">گەیشتن {fmtClock(new Date(Date.now() + r.duration * 1000))}</div>
            </button>
          ))}
          {active && (
            <div className="kw-go-row">
              <button className="kw-go" onClick={() => startNav(false)}><Navigation size={20} /> ئێستا بڕۆ</button>
              <button className="kw-ghost" onClick={() => startNav(true)} title="بۆ تاقیکردنەوە بەبێ ڕۆیشتن"><Play size={18} /> تاقیکردنەوە</button>
            </div>
          )}
        </div>
      )}

      {sheet === 'nav' && navInfo && (
        <div className="kw-navbar">
          <button className="kw-stop" onClick={stopNav} aria-label="وەستان"><X size={22} /></button>
          <div className="kw-nav-stats" onClick={showOverview} title="بینینی هەموو ڕێگاکە">
            <div><b>{fmtClock(navInfo.eta)}</b><small>گەیشتن</small></div>
            <div><b>{fmtDuration(navInfo.remainingSec)}</b><small>ماوە</small></div>
            <div><b>{fmtDist(navInfo.remaining)}</b><small>دووری</small></div>
          </div>
          <div className="kw-nav-tools">
            <button className="kw-icon" onClick={shareEta} aria-label="ناردنی کاتی گەیشتن"><Share2 size={20} /></button>
            <button className="kw-icon" onClick={openMenu} aria-label="مێنیو"><Menu size={21} /></button>
          </div>
          {demo && <span className="kw-demo-tag">تاقیکردنەوە</span>}
          {nav?.route && <span className="kw-nav-dest">بۆ {place?.name || 'شوێنی مەبەست'}</span>}
        </div>
      )}

      {sheet === 'report' && (
        <div className="kw-sheet kw-report-sheet">
          <Grab onDown={() => goBack()} />
          <div className="kw-place-head"><h2>{reportType ? reportById[reportType].label : 'چی دەبینیت؟'}</h2><button className="kw-icon" onClick={() => { setReportType(null); setSheet(nav ? 'nav' : 'home'); }}><X size={20} /></button></div>
          {!reportType && (
            <div className="kw-report-grid">
              {REPORTS.map((r) => (
                <button key={r.id} onClick={() => chooseType(r.id)} style={{ '--c': r.color }}>
                  {r.id === 'camera' || r.id === 'crash' || r.id === 'checkpoint' ? <span className="kw-rg-ic kw-rg-cam" dangerouslySetInnerHTML={{ __html: r.glyph }} /> : <span className="kw-rg-ic"><r.Icon size={28} /></span>}{r.label}
                </button>
              ))}
            </div>
          )}
          {reportType && (
            <>
              <div className="kw-subs">{reportById[reportType].subs.map((s) => <button key={s} className={reportSub === s ? 'on' : ''} onClick={() => setReportSub(s)}>{s}</button>)}</div>
              {reportType === 'camera' && (
                <>
                  <div className="kw-sub-title">سنووری خێرایی (km/h)</div>
                  <div className="kw-limits">{SPEED_LIMITS.map((l) => <button key={l} className={`kw-sign ${reportLimit === l ? 'on' : ''}`} onClick={() => setReportLimit(reportLimit === l ? null : l)}>{l}</button>)}</div>
                </>
              )}
              <div className="kw-go-row">
                <button className="kw-go" onClick={() => submitReport(reportType, reportSub, reportLimit)}><LocateFixed size={19} /> لە شوێنی خۆم</button>
                <button className="kw-ghost" onClick={startPick}><MapPin size={18} /> لەسەر نەخشە</button>
              </div>
              <button className="kw-link" onClick={() => setReportType(null)}>گەڕانەوە</button>
            </>
          )}
          <p className="kw-note">{reportType && PERMANENT.includes(reportType) ? 'ئەمە هەمیشەیی دەمێنێتەوە و لە ٣٠٠ مەتری پێشەوە جەرەس لێدەدات.' : 'ڕاپۆرتە کاتییەکان دوای چەند کاتژمێرێک لادەبرێن.'}</p>
        </div>
      )}

      {sheet === 'arrived' && (
        <div className="kw-sheet kw-arrived">
          <div className="kw-flag"><Flag size={34} /></div>
          <h2>گەیشتیت!</h2><p>{place?.name}</p>
          <button className="kw-go" onClick={stopNav}>باشە</button>
        </div>
      )}

      {sheet === 'menu' && (
        <div className="kw-drawer-bg" onClick={closeMenu}>
          <aside className="kw-drawer" onClick={(e) => e.stopPropagation()} {...swipeToClose(closeMenu)}>
            <div className="kw-drawer-head"><img src="/icon-192.png" alt="" /><div onClick={() => { adminTaps.current += 1; const left = 5 - adminTaps.current; if (left <= 0) { setShowAdmin(true); if (left === 0) flash(cloud.on ? 'بەشی بەڕێوەبەر کرایەوە ↓' : 'سەرەتا Firebase پێویستە (firebase.json)', cloud.on ? 'ok' : 'err'); } else if (adminTaps.current >= 2) flash(`${left} جاری تر`); }}><b>Kurd Nakhsha</b><small>ڕێگای باشتر بۆ هەمووان</small></div><button className="kw-icon kw-drawer-x" onClick={closeMenu} aria-label="داخستن"><X size={22} /></button></div>
            {(showAdmin || admin) && cloud.on && (
              <button className="kw-setting kw-admin-row" onClick={() => (admin ? adminSignOut() : NATIVE ? flash('بۆ بەڕێوەبەر، ئەپەکە لە Chrome بکەرەوە (Google ڕێگە نادات لە ناو ئەپ)', 'warn') : adminSignIn().catch((e) => flash(`چوونەژوورەوە سەرکەوتوو نەبوو (${e.code || 'error'})`, 'err')))}>
                <span><Crosshair size={19} /> بەڕێوەبەر</span>
                <small dir="ltr">{isAdmin ? `✓ ${admin} · دەرچوون` : admin ? `${admin.slice(4)} — بەڕێوەبەر نییە · دەرچوون` : 'چوونەژوورەوە بە Google'}</small>
              </button>
            )}
            <div className="kw-setting"><span>{dark ? <Moon size={19} /> : <Sun size={19} />} ڕووکاری نەخشە</span>
              <div className="kw-seg">{[['auto', 'خۆکار'], ['light', 'ڕووناک'], ['dark', 'تاریک']].map(([k, l]) => <button key={k} className={theme === k ? 'on' : ''} onClick={() => setTheme(k)}>{l}</button>)}</div>
            </div>
            <div className="kw-setting kw-vehicle-row"><span><Car size={19} /> ئایکۆنی ئۆتۆمبێل</span>
              <div className="kw-vehicles">
                {Object.entries(VEHICLES).map(([k, v]) => (
                  <button key={k} className={vehicle === k ? 'on' : ''} onClick={() => { setVehicle(k); flash(`${v.label} هەڵبژێردرا`); }}>
                    <span dangerouslySetInnerHTML={{ __html: vehicleSvg(k, 46) }} /><small>{v.label}</small>
                  </button>
                ))}
              </div>
            </div>
            <div className="kw-setting"><span><Route size={19} /> شێوازی گەشت</span>
              <div className="kw-seg">{Object.entries(MODES).map(([k, m]) => <button key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>{m.label}</button>)}</div>
            </div>
            <button className="kw-setting" onClick={() => setSheet('voice')}><span><AudioLines size={19} /> دەنگی کوردی</span><small>{voiceInfo.ready}/{voiceInfo.total} ئامادەیە</small></button>
            <button className="kw-setting" onClick={() => setVoiceOn(!voiceOn)}><span>{voiceOn ? <Volume2 size={19} /> : <VolumeX size={19} />} ڕێنمایی دەنگی</span><i className={`kw-switch ${voiceOn ? 'on' : ''}`} /></button>
            <button className="kw-setting" onClick={() => { setSavingFor('home'); setSheet('search'); }}><span><House size={19} /> گۆڕینی ماڵ</span><small>{places.home?.name || 'دیارینەکراوە'}</small></button>
            <button className="kw-setting" onClick={() => { setSavingFor('work'); setSheet('search'); }}><span><Briefcase size={19} /> گۆڕینی کار</span><small>{places.work?.name || 'دیارینەکراوە'}</small></button>
            {isAdmin && (
              <button className="kw-setting kw-stats-row" onClick={() => { setStats('loading'); userStats().then(setStats).catch((e) => { setStats(null); flash(/permission/i.test(String(e?.code || e)) ? 'Rulesـی Firebase نوێ بکەرەوە (devices) یان دووبارە وەک بەڕێوەبەر بچۆ ژوورەوە' : `نەتوانرا ژمارەکان بهێنرێن: ${String(e?.code || e?.message || e).slice(0, 60)}`, 'err'); }); }}>
                <span>📊 بەکارهێنەران</span>
                {stats && stats !== 'loading' ? (
                  <div className="kw-stats">
                    <div><b>{stats.all}</b><small>کۆی گشتی</small></div>
                    <div><b>{stats.today}</b><small>ئەمڕۆ</small></div>
                    <div><b>{stats.week}</b><small>٧ ڕۆژ</small></div>
                    <div><b>{stats.month}</b><small>٣٠ ڕۆژ</small></div>
                    <div><b>{stats.android}</b><small>🤖 ئەندرۆید</small></div>
                    <div><b>{stats.iphone}</b><small> iPhone</small></div>
                    <div><b>{stats.web}</b><small>🌐 وێب</small></div>
                    <div><b>{stats.newWeek}</b><small>نوێ (٧ ڕۆژ)</small></div>
                  </div>
                ) : <small>{stats === 'loading' ? '…' : 'دابگرە بۆ بینین'}</small>}
              </button>
            )}
            {isAdmin && (() => {
              const added = (cloud.items || []).filter((r) => PERMANENT.includes(r.type) && !removed.has?.(hazardKey(r))).sort((a, b) => b.t - a.t);
              return (
                <div className="kw-setting kw-added">
                  <button className="kw-added-head" onClick={() => setShowAdded((v) => !v)}>
                    <span>📍 دانراوەکانی بەکارهێنەران</span><small>{added.length} {showAdded ? '▲' : '▼'}</small>
                  </button>
                  {showAdded && (added.length ? (
                    <div className="kw-added-list">
                      {added.map((r) => {
                        const t = reportById[r.type]; const days = Math.floor((Date.now() - r.t) / 864e5);
                        return (
                          <button key={r.id} onClick={() => { closeMenu(); setFollow(false); setFocusId(r.id); setTimeout(() => M.current?.openReport(r.id, r.pos), 250); }}>
                            <span className="kw-added-ic" style={{ background: t?.color }}>{r.type === 'camera' ? '📷' : r.type === 'bump' ? '〰️' : '🚧'}</span>
                            <span className="kw-added-txt"><b>{t?.label}{r.limit ? ` · ${r.limit}` : ''}</b><small>{r.sub || ''}{r.sub ? ' · ' : ''}{days < 1 ? 'ئەمڕۆ' : `${days} ڕۆژ لەمەوبەر`} · 👍{r.up} 👎{r.down}{pos ? ` · ${fmtDist(haversine(pos, r.pos))}` : ''}</small></span>
                          </button>
                        );
                      })}
                    </div>
                  ) : <small className="kw-added-empty">هێشتا هیچ کامێرا، تاسە یان خاڵی پشکنینێک دانەنراوە</small>)}
                </div>
              );
            })()}
            {isAdmin && <div className="kw-setting"><span><Share2 size={19} /> ڕاپۆرتی هاوبەش</span><small>{cloud.on ? (cloud.error ? 'پەیوەندی نییە' : (() => { const c = liveReports.filter((r) => r.source === 'cloud'); const perm = c.filter((r) => PERMANENT.includes(r.type)).length; return `${c.length} · ${c.length - perm} کاتی · ${perm} هەمیشەیی`; })()) : 'ناچالاک'}</small></div>}
            {isAdmin && (
              <button className="kw-setting" onClick={exportHazards}><span><Download size={19} /> دابەزاندنی تاسە و کامێراکان</span><small>{liveReports.filter((r) => PERMANENT.includes(r.type)).length}</small></button>
            )}
            {!standalone && !NATIVE && <button className="kw-setting" onClick={installApp}><span><Download size={19} /> دامەزراندنی ئەپ لەسەر مۆبایل</span><small>بێ وێبگەڕ</small></button>}
            <button className="kw-setting" onClick={() => { setRecents([]); flash('مێژوو سڕایەوە'); }}><span><Trash2 size={19} /> سڕینەوەی مێژوو</span></button>
            <button className="kw-setting" onClick={() => { setSheet('home'); recenter(); }}><span><Crosshair size={19} /> GPS</span><small>{gpsState === 'ok' ? 'چالاک' : gpsState === 'denied' ? 'ڕێگەپێنەدراو' : '—'}{NATIVE && <span dir="ltr" style={{ display: 'block', fontSize: 10, opacity: 0.7 }}>{`bg:${BgGeo ? '✓' : '✗'} w:${String(watchId.current ?? '-').slice(0, 8)}${nativeDiag.err ? ` e:${nativeDiag.err}` : ''}${apkMine ? ` app:${apkMine.version}(${apkMine.build})` : ''}`}</span>}</small></button>
            <div className="kw-dev">
              <div><small>ئامادەکردن</small><b>{DEV_NAME}</b></div>
              <div className="kw-wa-col">
                <a className="kw-wa" href={`https://wa.me/${DEV_WHATSAPP}`} target="_blank" rel="noopener noreferrer" aria-label="واتسئاپ">
                  <span className="kw-wa-ic"><MessageCircle size={22} /><Phone size={10} /></span>
                  <span>WhatsApp</span>
                </a>
                <small className="kw-ver" dir="ltr">v.{SHOWN_VERSION}</small>
              </div>
            </div>

          </aside>
        </div>
      )}

      {sheet === 'voice' && <VoiceStudio onClose={() => setSheet('menu')} flash={flash} />}

      <div className={`kw-attr ${attrVisible || sat ? '' : 'hide'}`} dir="ltr">© OpenStreetMap{sat ? ' · Imagery © Esri, Maxar' : ''}</div>

      {ptr > 0 && <div className={`kw-ptr ${ptr >= 85 ? 'ready' : ''}`} style={{ transform: `translate(-50%, ${ptr}px) rotate(${ptr * 3}deg)` }}><RefreshCw size={22} /></div>}

      {apkOld && !nav && (
        <div className="kw-apkup" role="alert">
          <span>📲 وەشانێکی نوێی ئەپەکە هاتووە</span>
          <button className="kw-apkup-go" onClick={openApkDownload}>نوێکردنەوە</button>
          <button className="kw-apkup-x" onClick={() => setApkSkip(apkNewest)} aria-label="داخستن"><X size={18} /></button>
        </div>
      )}
      {toast && <div className={`kw-toast ${toast.kind}`} key={toast.t}>{toast.kind === 'err' ? <AlertTriangle size={17} /> : toast.kind === 'warn' ? <Route size={17} /> : <ThumbsUp size={17} />}{toast.text}</div>}
    </div>
  );
}

// drag handle: drag down / up, or tap
function Grab({ onUp, onDown, onTap }) {
  const st = useRef(null);
  const down = (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    st.current = { y: e.clientY, dy: 0, el: e.currentTarget.closest('.kw-sheet, .kw-navbar') };
  };
  const move = (e) => {
    const s = st.current; if (!s) return;
    s.dy = e.clientY - s.y;
    if (s.el) s.el.style.transform = `translateY(${Math.max(-40, s.dy)}px)`;
  };
  const up = () => {
    const s = st.current; st.current = null; if (!s) return;
    if (s.el) { s.el.style.transition = 'transform .2s ease'; s.el.style.transform = ''; setTimeout(() => { s.el.style.transition = ''; }, 220); }
    if (s.dy > 45) onDown?.(); else if (s.dy < -35) onUp?.(); else if (Math.abs(s.dy) < 8) onTap?.();
  };
  return <div className="kw-grab-btn" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} role="button" aria-label="ڕاکێشان"><span className="kw-grab" /></div>;
}

// swipe a side drawer to the right to close it
function swipeToClose(close) {
  let x0 = null, y0 = null;
  return {
    onTouchStart: (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; },
    onTouchEnd: (e) => {
      if (x0 == null) return;
      const dx = e.changedTouches[0].clientX - x0, dy = Math.abs(e.changedTouches[0].clientY - y0);
      if (dx > 70 && dy < 60) close();
      x0 = null;
    },
  };
}

function Shortcut({ icon: Icon, label, place, onGo, onSet }) {
  return (
    <button className="kw-shortcut" onClick={() => (place ? onGo(place) : onSet())}>
      <span className="kw-sc-ic"><Icon size={20} /></span>
      <span><b>{label}</b><small>{place ? place.name : 'دیاری بکە'}</small></span>
    </button>
  );
}

// the app only runs on its own address (a copied site shows a notice instead)
const MAIN_HOST = 'kurdwaze-barzan.vercel.app';
const HOST_OK = /^(kurdwaze-barzan(-[a-z0-9-]+)?\.vercel\.app|localhost|127\.0\.0\.1)$/.test(location.hostname) || location.protocol === 'file:';
function Blocked() {
  return (
    <div style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: '#0f1b2d', color: '#fff', textAlign: 'center', padding: 24, fontFamily: 'Noto Sans Arabic, Tahoma, sans-serif' }}>
      <div><h2>Kurd Nakhsha</h2><p>ئەم ئەپە تەنها لە ماڵپەڕی فەرمی خۆی کار دەکات.</p><a href={`https://${MAIN_HOST}`} style={{ color: '#7cc4ff' }}>{MAIN_HOST}</a></div>
    </div>
  );
}
class Guard extends React.Component {
  constructor(p) { super(p); this.state = { err: null }; }
  static getDerivedStateFromError(err) { return { err }; }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div dir="rtl" style={{ padding: 24, fontFamily: 'sans-serif', textAlign: 'center', marginTop: 80 }}>
        <h2>کێشەیەک ڕوویدا</h2>
        <p>تکایە وێنەی ئەم شاشەیە بنێرە بۆ گەشەپێدەر، دواتر دووبارە بیکەرەوە.</p>
        <pre dir="ltr" style={{ whiteSpace: 'pre-wrap', fontSize: 12, background: '#eee', padding: 10, borderRadius: 8, textAlign: 'left' }}>{String(this.state.err?.stack || this.state.err).slice(0, 600)}</pre>
        <button onClick={() => location.reload()} style={{ padding: '12px 24px', fontSize: 16, borderRadius: 12, border: 0, background: '#1a8cff', color: '#fff' }}>دووبارە کردنەوە</button>
      </div>
    );
  }
}
createRoot(document.getElementById('root')).render(HOST_OK ? <Guard><App /></Guard> : <Blocked />);
