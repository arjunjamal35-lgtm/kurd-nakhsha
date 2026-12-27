/*! Kurd Nakhsha — © Barzan Jamal. All rights reserved. */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Search, X, Menu, Volume2, VolumeX, LocateFixed, Navigation, House, Briefcase, Clock, MapPin, Flag,
  ArrowUp, CornerUpLeft, CornerUpRight, ArrowUpLeft, ArrowUpRight, Undo2, RotateCw, Car, Moon, Sun,
  Route, AlertTriangle, LoaderCircle, ThumbsUp, Play, Siren, Ban, Camera, CarFront, Trash2, ChevronLeft,
  Crosshair, Share2, Mic, Footprints, AudioLines, Waves, Download, Check, RefreshCw, MessageCircle, Phone, Layers,
  Star, Plus, Pencil, Gauge, Box, ArrowUp as MoveUp, Bell, MoreHorizontal, Satellite, Map as MapIcon, ChevronDown, ChevronUp,
  Accessibility, Compass, Repeat,
} from 'lucide-react';
import { haversine, bearing, cumulative, snapToLine, snapOnTrip, nearBetween, pointAlong, fmtDist, fmtDuration, fmtClock } from './geo.js';
import { instruction, iconKey, streetName } from './maneuver.js';
import { createMap } from './map.js';
import { aheadOnRoad, ROUTE_TOL, ROAD_POINT, pathState, roadPointDist, straightHeading, camCloseDist, CAM_FAR, CAM_NEAR, CAM_ONCE, BACK_BY, BACK_AGAIN } from './alertgeo.js';
import { cleanHeard, closeNames, latinToSorani, isLatinOnly, PLACE_TERMS, userTerms, pickIndex, PICK_WORDS } from './voicefix.js';
import { offlineReady, offlineSearch, offlinePlacesReady, offlineRoute, offlineRoadsReady, offlineSupported, offlineStatus } from './offline.js';
// v52: the offline-map menu row is only loaded inside the Android app
// v61: the offline-map part of the menu is a separate file. With no internet it could not be fetched if the
// phone had never opened this version of the menu, and the whole app showed the error page. Now it is fetched
// early while there is internet (the service worker keeps it), and if it still can't load, the menu shows a note.
const loadOfflineMap = () => import('./OfflineMap.jsx');
const OfflineMap = React.lazy(() => loadOfflineMap().catch(() => ({ default: OfflineMapMissing })));
function OfflineMapMissing() { return <p className="kw-hint">بەشی نەخشەی بێ ئینتەرنێت ئێستا ناکرێتەوە. کاتێک ئینتەرنێت هاتەوە، ئەپەکە دابخە و بیکەرەوە.</p>; }
import { VEHICLES, vehicleSvg } from './vehicles.js';
import { initShared, watchReports, addReport, voteReport, alreadyVoted, REPORT_SUBS, startTrip, updateTrip, watchTrip, onAdmin, adminSignIn, adminSignOut, adminEmail, deleteReport, removeHazard, watchRemoved, hazardKey, watchEdits, setCameraLimit, pingDevice, userStats, isMine, removeMine, removeQueued } from './shared.js';
import { say, stopVoice, loadVoice, primeAudio, maneuverKeys, voiceStats, hasClip, setVoiceRoute, nativeShape, nativeClips, nativeVoice, voiceDevice, setChimeOnly, setChimeAlways , lastSpokeAt, setKurdishVoice, hushVoice, cancelSpeech, TEXT } from './voice.js';
import { areaOf, cityOf, hereText, shouldAskHere, HERE_EXACT } from './here.js';
import { buildNavPlan, markSpoken, routeLimits, stepKey } from './navplan.js';
import { startCompass, compassNow, compassSoon, clockOf, clockKey, clockWord, VIB, VIB_HELP, vibFor, buzz, canVibrate, routeJunctions, setNativeVibrate, resetBuzz, isIOS, tone, watchSilence } from './blind.js';

// v46: anything that came from the shared cloud is shown as plain text, never as HTML
const esc = (v) => String(v ?? '').replace(/[&<>"'`]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]));

const DEV_NAME = 'بەرزان جمال';
const SHOWN_VERSION = 'v.0.1'; // v106: what people see for the app and for the web (menu; also in public/download.html). The real numbers
// (APP_VERSION below, public/apk.json) keep counting up, because updates go by them; a tap on the text shows them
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
if (NATIVE) setTimeout(() => { if (navigator.onLine !== false) loadOfflineMap().catch(() => {}); }, 4000); // v61: keep it on the phone
const nativeDiag = { err: '' }; // shown in the menu (GPS row) inside the Android app
const DEV_WHATSAPP = '9647701469591'; // 0770 146 9591 with Iraq code
const CLIP_DIST = [2000, 1000, 800, 500, 400, 300, 200, 150, 100, 50];
const distKey = (t) => (t >= 1000 ? `in_${t / 1000}km` : `in_${t}`);
// the recorded distance closest to d, if it is close enough to be honest (within ~15 %)
// only distances that are recorded (so the sentence is never half Arabic, half Kurdish); all of them if nothing is recorded yet
const usableDist = (list) => { const rec = list.filter((t) => hasClip(distKey(t))); return CLIP_DIST.some((t) => hasClip(distKey(t))) ? rec : list; };
const matchingClip = (d) => { const pool = usableDist(CLIP_DIST); if (!pool.length) return null; const t = pool.reduce((a, b) => (Math.abs(b - d) < Math.abs(a - d) ? b : a)); return Math.abs(t - d) <= Math.max(20, d * 0.15) ? t : null; };
import VoiceStudio from './VoiceStudio.jsx';
import AppUpdateBar, { useAppUpdate } from './AppUpdate.jsx';
import './style.css';

/* ---------------- constants ---------------- */
const APP_VERSION = '106'; // shown as v1, v2, v3 … — add 1 on every update
// newest Android app build. v46: the real number comes from public/apk.json (the same file the APK
// build reads), this is only used until that file has loaded. Installed apps with an older build show a notice.
const LATEST_APK_BUILD = 26; // v105: build 26 (1.24): with the screen locked and no route, a camera passed before is said again on the way back. v102: build 25 (1.23): the app downloads its own updates and opens Android's install window (KnUpdate). v100: build 24 (1.22): with the screen locked, a camera is said 500 m and 200 m before it. v97: build 23 (1.21): with the screen locked, the turns after coming back on the same road (a stop in a dead-end road, a U-turn) are said. v92: build 22 (1.20): with the screen locked and no route, a camera or speed bump is said only when it is on the road the car is driving, not in a side street or a parallel road. v90: build 21 (1.19): Android's own voice is Arabic before Persian, with the Kurdish letters made readable for it. v89: build 20 (1.18): the «نابینا» mode ignores a rough GPS fix with the screen locked, and two quick presses of a volume button ask «لە کوێم؟» / repeat. v84: build 19 (1.17) vibrates through Android itself also with the screen on. v82: build 18 (1.16) vibrates for the «نابینا» mode, also with the screen locked. v79: build 17 (1.15) keeps waiting for the car when two prompts come close together, and Bluetooth without hands-free stays as music. v78: build 16 (1.14) fixes the phone staying awake after arriving, waits for the car's call audio, and a locked-screen voice that could stop for good. v74: build 15 (1.13) keeps the phone from staying awake while parked after a trip, and the map download keeps going with the screen off. v73: build 14 (1.12) warns for cameras and the other reports with the screen locked also without a route. v67: build 13 (1.11) fixes a rare stop of the locked-screen voice. v66: build 12 (1.10) says the speed limits too with the screen locked. v52: build 7 adds the offline map of Iraq (KnOffline). v53: build 8 adds routes and search without internet. v54: build 9 keeps speaking with the screen locked (KnNav). build 10 was the broken 1.8; v57: build 11 (1.9) replaces it, same native code as build 9
// where the map opens: the user's last known place (any city in Iraq), or Sulaymaniyah the very first time
const DEFAULT_CENTER = (() => {
  try { const p = JSON.parse(localStorage.getItem('kw-last-pos')); if (Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) return p; } catch { /* ignore */ }
  return [35.5613, 45.43];
})();
const IRAQ_BBOX = '38.7,29.0,48.8,37.4';
const REPORT_TTL = { wait: 1, checkpoint: Infinity, traffic: 2, police: 2, crash: 2, hazard: 2, closure: 12, camera: Infinity, bump: Infinity }; // hours
const WAIT_SUBS = REPORT_SUBS.wait; // checkpoint waiting times (same list as firestore.rules)
const PERMANENT = ['camera', 'bump', 'checkpoint']; // stay on the map until removed
const ALERT_RADIUS = 300; // metres: chime + voice when this close
const SPEED_LIMITS = [30, 40, 50, 60, 70, 80, 100, 120];
// v58: speed limits that have a recorded Sorani clip "سنووری خێرایی …" (voice.js, limit_<n>)
const LIMIT_CLIPS = [20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120];
const FAV_EMOJIS = ['⭐', '❤️', '🏠', '🏢', '🏫', '🏥', '🕌', '🛒', '⛽', '☕', '🍽️', '🏋️', '👪', '🌳'];
// v58: how many seconds a report on a route counts for when the best route is picked
const ROUTE_PENALTY = { traffic: 420, closure: 5400, crash: 300, hazard: 60, police: 0, camera: 0, bump: 4, checkpoint: 90 };
const WAIT_MINUTES = [0, 5, 20, 40]; // same order as the checkpoint waiting times
const WEEKDAYS = ['یەکشەممە', 'دووشەممە', 'سێشەممە', 'چوارشەممە', 'پێنجشەممە', 'هەینی', 'شەممە'];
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
  // v82: walking for blind people. Routes are the walking ones (route.mode stays 'foot', route.blind = true), with closer
  // prompts, a warning at 14 m off the path (warn), "you are on the right path" every okEvery metres, crossings,
  // the clock face and vibrations. Normal walking (foot) is unchanged.
  blind: { label: 'نابینا', Icon: Accessibility, offRoute: 25, arrive: 15, far: 100, near: 15, warn: 14, nearLead: 30, okEvery: 80 },
};
const cfgOf = (r) => MODES[r?.blind ? 'blind' : r?.mode] || MODES.car;
const modeKey = (r) => (r?.blind ? 'blind' : r?.mode || 'car'); // the mode to ask the router for again (re-route, a stop)
// distances read out by the phone's voice (fmtDist's «م» would be read as a letter)
const spokenDist = (m) => (m < 1000 ? `${Math.max(5, Math.round(m / 10) * 10)} مەتر` : `${(m / 1000).toFixed(1)} کیلۆمەتر`);
const markBlind = (rs) => rs.map((r) => ({ ...r, blind: true }));
// the "after N metres" distances for a trip (the page and the locked-screen plan use the same ones)
const navLadder = (r, kmh) => (r.mode === 'car' ? (kmh > 70 ? [1000, 500, 300, 200] : [500, 300, 200, 150]) : r.blind ? [100, 50] : [200, 100]);
// v82: what a blind person on foot is warned about (cameras, bumps, police and traffic are for cars)
const BLIND_ALERTS = ['hazard', 'closure'];
const EMPTY_SETS = { car: null, foot: null, blind: null };

/* ---------------- small helpers ---------------- */
function useStored(key, initial) {
  const [v, setV] = useState(() => { try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : initial; } catch { return initial; } });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage blocked */ } }, [key, v]);
  return [v, setV];
}

const speak = (keys, enabled) => { if (enabled) say(keys); };

// v74: where the voice goes in the Android app when the car is connected by Bluetooth
const VOICE_OUTS = [
  ['smart', 'خۆکار', 'کە گۆرانی لە مۆبایلەکەوە لێدەدەیت، وەک مۆسیقا دەچێت و گۆرانییەکە تەنها کز دەبێت. کە هیچ لێنادەیت (ئۆتۆمبێل لەسەر ڕادیۆ/FM)، وەک تەلەفون دەچێت، ئۆتۆمبێل ڕادیۆکە دەبڕێت و دەیبیستیت.'],
  ['nav', 'وەک مۆسیقا', 'هەمیشە وەک مۆسیقای بلوتوس دەچێت و گۆرانی تەنها کز دەبێت. ئەگەر ئۆتۆمبێل لەسەر ڕادیۆ (FM) بێت، نایبیستیت.'],
  ['call', 'وەک تەلەفون', 'هەمیشە وەک پەیوەندی تەلەفون دەچێت بۆ ئۆتۆمبێل: ڕادیۆ یان گۆرانی بۆ ماوەی ڕێنماییەکە دەوەستێت.'],
  ['phone', 'لە مۆبایل', 'لە بڵندگۆی مۆبایلەکە خۆی دەوترێت، نەک لە ئۆتۆمبێل.'],
];
// v98: a fresh install starts with «لە مۆبایل»; whoever has the old key (before v74) keeps what v74 gave them
const FIRST_VOICE_OUT = (() => { try { const old = localStorage.getItem('kw-voice-out'); return old === null ? 'phone' : JSON.parse(old) === 'auto' ? 'call' : 'smart'; } catch { return 'phone'; } })();

/* ---------------- locations people send (WhatsApp, Google Maps, geo:, our own links) ---------------- */
const SITE = 'https://kurdwaze-barzan.vercel.app';
// v46: a small arrow for each lane in the turn banner
const laneGlyph = (ind) => {
  const k = (Array.isArray(ind) ? ind : []).join(',');
  if (/uturn/.test(k)) return '↶';
  if (/sharp left|(^|,)left/.test(k) && /straight/.test(k)) return '↰↑';
  if (/sharp right|(^|,)right/.test(k) && /straight/.test(k)) return '↑↱';
  if (/slight left/.test(k)) return '↖';
  if (/slight right/.test(k)) return '↗';
  if (/left/.test(k)) return '↰';
  if (/right/.test(k)) return '↱';
  return '↑';
};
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

const NOMI_CACHE = new Map();
async function searchPlaces(q, near, signal) {
  const [lat, lon] = near || DEFAULT_CENTER;
  // coordinates or a map link pasted into the search box
  const loc = parseLocation(q);
  if (loc?.pos) return [{ id: 'loc', name: loc.label || 'شوێنی دیاریکراو', address: `${loc.pos[0].toFixed(5)}, ${loc.pos[1].toFixed(5)}`, pos: loc.pos }];
  // v53 (Android app): no internet, but the place names of Iraq are on the phone
  const cat0 = CATEGORIES.find((c) => CAT_WORDS[c.id]?.test(q));
  if (navigator.onLine === false && offlinePlacesReady()) return rankPlaces(await offlineSearch(q, [lat, lon], cat0?.id), q, lat, lon);
  // the same words in other scripts
  const variants = [q];
  if (hasArabicScript(q)) { const ar = toArabic(q); if (ar !== q) variants.push(ar); const la = toLatin(q); if (la.length > 2) variants.push(la); }
  const jobs = variants.map((v) => photon(v, lat, lon, signal));
  // a kind of place ("دەرمانخانە", "صيدلية", "pharmacy"): nearest ones first
  const cat = CATEGORIES.find((c) => CAT_WORDS[c.id]?.test(q));
  if (cat) jobs.push(fetchNearby(cat, [lat, lon]).then((xs) => xs.slice(0, 12).map((x) => ({ ...x, isCat: true }))));
  const settled = await Promise.allSettled(jobs);
  // v46: Nominatim allows very few requests: ask it only when the faster search found (almost) nothing
  const found = settled.reduce((n, x) => n + (x.status === 'fulfilled' ? x.value.length : 0), 0);
  if (found < 3 && q.trim().length >= 3 && !signal?.aborted) {
    const key = `${q.trim()}|${lat.toFixed(1)},${lon.toFixed(1)}`;
    const job = NOMI_CACHE.get(key) || nominatim(q, lat, lon, signal);
    settled.push(...(await Promise.allSettled([job])));
    if (settled[settled.length - 1].status === 'fulfilled') NOMI_CACHE.set(key, Promise.resolve(settled[settled.length - 1].value));
  }
  if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
  // v53: every search server failed (no internet, or blocked): use the names on the phone if there are any
  if (settled.every((s) => s.status === 'rejected') && offlinePlacesReady()) {
    const local = await offlineSearch(q, [lat, lon], cat?.id);
    if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
    return rankPlaces(local, q, lat, lon);
  }
  const all = settled.flatMap((s) => (s.status === 'fulfilled' ? s.value : []));
  if (!all.length && settled.every((s) => s.status === 'rejected')) throw new Error('search');
  return rankPlaces(all, q, lat, lon);
}

// merge the same place from two sources, pick the name to show and put the best matches first
function rankPlaces(all, q, lat, lon) {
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
    return m * 2 + (x.isCat ? 3 : 0) + (x.imp || 0) - Math.log10(1 + km) - (km > 300 ? 3 : 0); // v87: far away comes last
  };
  // v87: Kuwait is inside the search box around Iraq: its places are not shown (a Kurdish word heard badly found one there)
  return out.filter((x) => !(x.pos[0] < 29.95 && x.pos[1] > 46.55)).map((x) => ({ ...x, address: x.alt && !x.address.includes(x.alt) ? [x.alt, x.address].filter(Boolean).join(' · ') : x.address, _s: score(x) }))
    .sort((a, b) => b._s - a._s).slice(0, 15);
}

// v99: the area of the point itself (null when there is no answer). zoom=14 asks for the quarter; with a street (zoom 17/18)
// the answer carries the quarter of the middle of that street, which for a long street can be another quarter.
async function addressOf(p) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&accept-language=ckb,ar,en&lat=${p[0]}&lon=${p[1]}`);
    if (!r.ok) return null;
    return (await r.json()).address || null;
  } catch { return null; }
}

async function reverseGeocode(pos) {
  try {
    const own = withTimeout(addressOf(pos), 5000); // v99: the quarter of the point, not of the street
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&accept-language=ckb,ar,en&lat=${pos[0]}&lon=${pos[1]}`);
    const d = await r.json();
    const a = d.address || {};
    return { name: d.name || a.road || a.neighbourhood || a.suburb || 'شوێنی دیاریکراو', address: [a.road, areaOf((await own) || {}) || areaOf(a), cityOf(a), a.state].filter(Boolean).filter((v, i, arr) => arr.indexOf(v) === i).join('، ') };
  } catch { return { name: 'شوێنی دیاریکراو', address: `${pos[0].toFixed(5)}, ${pos[1].toFixed(5)}` }; }
}

// v82: «لە کوێم؟» (where am I) in the blind mode: the street and the area of a point
async function reverseGeocodeFull(p) {
  try {
    const own = withTimeout(addressOf(p), 5000); // v99
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=ckb,ar,en&lat=${p[0]}&lon=${p[1]}`);
    const d = await r.json();
    const a = d.address || {};
    return { road: a.road || a.pedestrian || a.footway || a.path || '', area: areaOf((await own) || {}) || areaOf(a) || cityOf(a) };
  } catch { return null; }
}
// …and the nearest place with a name around it (a shop, a mosque, a school…), within 120 m
async function nearestPlace(p) {
  const lat = p[0].toFixed(4), lon = p[1].toFixed(4); // ~10 m squares: the same question is answered from the cache
  const d = await overpass(`[out:json][timeout:15];nwr(around:120,${lat},${lon})["name"][~"^(amenity|shop|tourism|leisure|office|healthcare|craft|historic|public_transport)$"~"."];out center 40;`);
  let best = null;
  for (const el of d.elements || []) {
    const la = el.lat ?? el.center?.lat, lo = el.lon ?? el.center?.lon;
    if (la == null) continue;
    const name = osmName(el.tags || {});
    if (!name) continue;
    const dist = haversine(p, [la, lo]);
    if (!best || dist < best.dist) best = { name, pos: [la, lo], dist };
  }
  return best;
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
// v46: the map is cut into fixed squares of about 2 km; every phone in the same square asks the very
// same question, so Vercel answers it from its cache instead of asking Overpass again
const LIMIT_CELL = 0.02;
const limitCell = (p) => `${Math.floor(p[0] / LIMIT_CELL)},${Math.floor(p[1] / LIMIT_CELL)}`;
async function fetchRoadLimits(p) {
  const lat = ((Math.floor(p[0] / LIMIT_CELL) + 0.5) * LIMIT_CELL).toFixed(3), lon = ((Math.floor(p[1] / LIMIT_CELL) + 0.5) * LIMIT_CELL).toFixed(3);
  // v58: also roads where the limit is only given for one direction (maxspeed:forward / maxspeed:backward)
  const d = await overpass(`[out:json][timeout:25];way(around:1900,${lat},${lon})["highway"][~"^maxspeed(:forward|:backward)?$"~"^[0-9]"];out tags geom;`);
  const num = (v) => { const n = parseInt(v, 10); return n > 0 ? (/mph/.test(String(v)) ? Math.round(n * 1.609) : n) : null; };
  return (d.elements || []).map((w) => {
    const t = w.tags || {};
    const both = num(t.maxspeed);
    const fwd = num(t['maxspeed:forward']) || both, bwd = num(t['maxspeed:backward']) || both;
    const limit = fwd || bwd;
    if (!limit || !w.geometry?.length) return null;
    const coords = w.geometry.map((g) => [g.lat, g.lon]);
    return { limit, fwd, bwd, coords, cum: cumulative(coords) };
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
  const lat = (Math.round(p[0] * 100) / 100).toFixed(2), lon = (Math.round(p[1] * 100) / 100).toFixed(2); // ~1 km grid: shared, cached answers
  const d = await overpass(`[out:json][timeout:20];nwr${cat.q}(around:7000,${lat},${lon});out center 60;`);
  return (d.elements || []).map((el) => {
    const la = el.lat ?? el.center?.lat, lo = el.lon ?? el.center?.lon;
    if (la == null) return null;
    const t = el.tags || {};
    const addr = [t['addr:street'], t['addr:city']].filter(Boolean).join('، ');
    return { id: `c${el.type[0]}${el.id}`, name: osmName(t) || cat.label, address: addr || cat.label, pos: [la, lo], emoji: cat.emoji };
  }).filter(Boolean).sort((a, b) => haversine(p, a.pos) - haversine(p, b.pos)).slice(0, 40);
}
// v89: the «نابینا» mode: pedestrian crossings and traffic lights on the walking route (OpenStreetMap), each with
// how far along the route it is. The route is cut in pieces of about 500 m, each piece asked with its own small box.
async function fetchCrossings(r) {
  const boxes = [];
  const pad = 0.00025; // ≈ 25 m
  for (let a = 0; a < r.distance && boxes.length < 40; a += 500) {
    let s = 90, w = 180, n = -90, e = -180;
    for (let d = a; d <= Math.min(r.distance, a + 500); d += 25) { const { p } = pointAlong(r.coords, r.cum, d); s = Math.min(s, p[0]); n = Math.max(n, p[0]); w = Math.min(w, p[1]); e = Math.max(e, p[1]); }
    boxes.push(`${(s - pad).toFixed(5)},${(w - pad).toFixed(5)},${(n + pad).toFixed(5)},${(e + pad).toFixed(5)}`);
  }
  if (!boxes.length) return [];
  const q = `[out:json][timeout:20];(${boxes.map((b) => `node["highway"~"^(crossing|traffic_signals)$"](${b});`).join('')});out 600;`;
  if (q.length > 3900) return [];
  const d = await overpass(q);
  const out = [];
  for (const el of d.elements || []) {
    if (el.lat == null) continue;
    const sn = snapToLine([el.lat, el.lon], r.coords, r.cum);
    if (sn.dist > 12 || sn.along < 5 || sn.along > r.distance - 10) continue;
    const t = el.tags || {};
    const signals = t.highway === 'traffic_signals' || /traffic_signals/.test(t.crossing || '') || t['crossing:signals'] === 'yes' || t.crossing_ref === 'pelican' || t.crossing_ref === 'toucan';
    out.push({ at: Math.round(sn.along), kind: signals ? 'signals' : 'crossing' });
  }
  out.sort((a, b) => a.at - b.at);
  // one crossing for each spot (a crossing usually has a node on each side of the road): traffic lights win
  const merged = [];
  for (const c of out) { const last = merged[merged.length - 1]; if (last && c.at - last.at < 20) { if (c.kind === 'signals') last.kind = 'signals'; continue; } merged.push(c); }
  return merged;
}
// v46: places of one kind close to the road still ahead (500 m on either side), nearest along the road first
async function fetchAlongRoute(cat, coords, cum, fromAlong) {
  const total = cum[cum.length - 1];
  const end = Math.min(total, fromAlong + 150000); // the next 150 km
  const step = Math.max(1500, (end - fromAlong) / 60);
  const pts = [];
  for (let a = fromAlong; a <= end; a += step) pts.push(pointAlong(coords, cum, a).p);
  if (pts.length < 2) return [];
  const line = pts.map((p) => `${p[0].toFixed(4)},${p[1].toFixed(4)}`).join(',');
  const d = await overpass(`[out:json][timeout:25];nwr${cat.q}(around:500,${line});out center 80;`);
  return (d.elements || []).map((el) => {
    const la = el.lat ?? el.center?.lat, lo = el.lon ?? el.center?.lon;
    if (la == null) return null;
    const sn = snapToLine([la, lo], coords, cum);
    if (sn.along < fromAlong || sn.dist > 600) return null;
    const t = el.tags || {};
    return { id: `a${el.type[0]}${el.id}`, name: osmName(t) || cat.label, emoji: cat.emoji, pos: [la, lo], ahead: sn.along - fromAlong, off: sn.dist };
  }).filter(Boolean).sort((a, b) => a.ahead - b.ahead).slice(0, 25);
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
const valhallaQuery = (from, to, via, costing) => ({ locations: [from, ...via, to].map((p) => ({ lat: p[0], lon: p[1] })), costing, alternates: via.length ? 0 : 2, format: 'osrm', directions_options: { units: 'kilometers' } });
// v74: a routing server that hangs (weak signal) no longer keeps the routes screen loading for minutes
const fetchT = (url, ms = 12000) => {
  if (typeof AbortController === 'undefined') return fetch(url);
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms);
  return fetch(url, { signal: ac.signal }).finally(() => clearTimeout(t));
};
const fixGeometry = (d) => { d.routes.forEach((rt) => { if (typeof rt.geometry === 'string') rt.geometry = { coordinates: decodePolyline6(rt.geometry) }; }); return d; };
async function fetchTruckData(from, to, via = []) {
  const q = valhallaQuery(from, to, via, 'truck');
  const r = await fetchT(`https://valhalla1.openstreetmap.de/route?json=${encodeURIComponent(JSON.stringify(q))}`, 15000);
  if (!r.ok) throw new Error('truck');
  const d = await r.json();
  if (d.code !== 'Ok' || !d.routes?.length) throw new Error('truck');
  return fixGeometry(d);
}
// v53 (Android app): the same route worked out on the phone from the downloaded roads of Iraq
async function fetchOfflineData(from, to, mode, vehicle, via) {
  const costing = mode === 'foot' ? 'pedestrian' : vehicle === 'truck' ? 'truck' : 'auto';
  const d = await offlineRoute(valhallaQuery(from, to, via, costing));
  if (d?.code !== 'Ok' || !d.routes?.length) throw new Error('route');
  return { data: fixGeometry(d), truck: costing === 'truck' };
}

// v58: a second, different router (Valhalla, FOSSGIS public server) for more choice when OSRM gives fewer than 3 routes
async function fetchValhallaAlts(from, to, via = []) { // v74: keeps the stops (the last-try route used to skip them)
  const q = valhallaQuery(from, to, via, 'auto');
  const r = await fetchT(`https://valhalla1.openstreetmap.de/route?json=${encodeURIComponent(JSON.stringify(q))}`);
  if (!r.ok) throw new Error('alt');
  const d = await r.json();
  if (d.code !== 'Ok' || !d.routes?.length) throw new Error('alt');
  return fixGeometry(d);
}
const withTimeout = (job, ms) => Promise.race([job, new Promise((res) => setTimeout(() => res(null), ms))]);
// v59: fast "how far is this point from the route" for long routes. The route's pieces are put in squares of
// about 300 m once, so a point is only compared with the few pieces near it (v58 compared it with the whole
// route, which froze the phone on long routes with many reports or cameras on the way)
const RG = 0.003;
const routeGrids = new WeakMap();
function routeGrid(r) {
  let g = routeGrids.get(r);
  if (g) return g;
  g = new Map();
  const c = r.coords;
  for (let i = 0; i < c.length - 1; i++) {
    const a = c[i], b = c[i + 1];
    const i0 = Math.floor(Math.min(a[0], b[0]) / RG), i1 = Math.floor(Math.max(a[0], b[0]) / RG);
    const j0 = Math.floor(Math.min(a[1], b[1]) / RG), j1 = Math.floor(Math.max(a[1], b[1]) / RG);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > 400) continue; // a broken piece hundreds of km long: skip it
    for (let x = i0; x <= i1; x++) for (let y = j0; y <= j1; y++) { const k = `${x},${y}`; const l = g.get(k); if (l) l.push(i); else g.set(k, [i]); }
  }
  routeGrids.set(r, g);
  return g;
}
// metres from p to the route, or Infinity when it is further than about 300 m
function distToRoute(p, r) {
  const g = routeGrid(r);
  const ci = Math.floor(p[0] / RG), cj = Math.floor(p[1] / RG);
  const kx = 111320 * Math.cos((p[0] * Math.PI) / 180), ky = 110540;
  let best = Infinity;
  const seen = new Set();
  for (let x = ci - 1; x <= ci + 1; x++) for (let y = cj - 1; y <= cj + 1; y++) {
    for (const i of g.get(`${x},${y}`) || []) {
      if (seen.has(i)) continue; seen.add(i);
      const a = r.coords[i], b = r.coords[i + 1];
      const ax = (a[1] - p[1]) * kx, ay = (a[0] - p[0]) * ky, bx = (b[1] - p[1]) * kx, by = (b[0] - p[0]) * ky;
      const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
      const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
      const d = Math.hypot(ax + t * dx, ay + t * dy);
      if (d < best) best = d;
    }
  }
  return best;
}
// share of route b (0..1) that runs on top of route a
function overlapShare(a, b) {
  const total = b.cum[b.cum.length - 1];
  const n = Math.min(120, Math.max(8, Math.round(total / 300)));
  let same = 0;
  for (let k = 0; k <= n; k++) if (distToRoute(pointAlong(b.coords, b.cum, (total * k) / n).p, a) < 40) same++;
  return same / (n + 1);
}

// v46: `via` = stops on the way (e.g. a petrol station picked from "search along the route")
async function fetchRoutes(from, to, mode = 'car', vehicle = 'sedan', via = []) {
  if (mode === 'blind') return markBlind(await fetchRoutes(from, to, 'foot', vehicle, via)); // v82: the walking route, for the blind mode
  let data = null, truck = false;
  // v53: no internet and the roads of Iraq are on the phone: work the route out on the phone
  if (navigator.onLine === false && offlineRoadsReady()) {
    try { ({ data, truck } = await fetchOfflineData(from, to, mode, vehicle, via)); } catch { /* try the servers anyway */ }
  }
  if (!data && mode === 'car' && vehicle === 'truck') {
    try { data = await fetchTruckData(from, to, via); truck = true; } catch { /* fall back to the normal car route */ }
  }
  const pts = [from, ...via, to].map((p) => `${p[1]},${p[0]}`).join(';');
  for (const base of data ? [] : ROUTERS[mode]) {
    try {
      const r = await fetchT(`${base}/${pts}?alternatives=${mode === 'car' && !via.length ? 3 : 'false'}&overview=full&geometries=geojson&steps=true`);
      if (!r.ok) continue;
      const d = await r.json();
      if (d.code === 'Ok' && d.routes?.length) { data = d; break; }
    } catch { /* try next server */ }
  }
  // v53: every server failed (no signal, or blocked): try the phone's own roads
  if (!data && navigator.onLine !== false && offlineRoadsReady()) {
    try { ({ data, truck } = await fetchOfflineData(from, to, mode, vehicle, via)); } catch { /* nothing more to try */ }
  }
  // v59: OSRM failed: the other router (Valhalla) is the last try for a car
  if (!data && mode === 'car' && navigator.onLine !== false) {
    const alt = await withTimeout(fetchValhallaAlts(from, to, via).catch(() => null), 15000);
    if (alt?.routes?.length) data = alt;
  }
  if (!data) throw new Error('route');
  return buildRoutes(data.routes, mode, truck, via);
}

function buildRoutes(list, mode, truck, via = []) {
  const built = list.map((rt, i) => {
    const coords = rt.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
    const cum = cumulative(coords);
    let hint = 0;
    // all legs one after another; the "arrive"/"depart" between two legs (at a stop) are dropped
    const legs = rt.legs || [];
    let since = 0; // metres from the step kept before to this one
    const allSteps = [];
    legs.forEach((l, li) => (l.steps || []).forEach((st) => {
      const drop = (st.maneuver?.type === 'arrive' && li < legs.length - 1) || (st.maneuver?.type === 'depart' && li > 0);
      if (!drop) { allSteps.push({ ...st, leg: li, since }); since = 0; }
      since += st.distance || 0;
    }));
    let before = 0;
    const steps = allSteps.map((s) => {
      const at = [s.maneuver.location[1], s.maneuver.location[0]];
      let snap = snapToLine(at, coords, cum, hint);
      // v97: a road driven there and back (a stop in a dead-end road) passes the same junction twice, and the second turn
      // was put at the first pass: where the step really is, by the distance from the step before
      const should = before + s.since;
      if (Math.abs(snap.along - should) > 30 && haversine(pointAlong(coords, cum, should).p, at) < 25) {
        const p = pointAlong(coords, cum, should);
        snap = { along: Math.min(should, cum[cum.length - 1]), index: Math.max(0, p.i) };
      }
      hint = snap.index; before = snap.along;
      return { ...s, along: snap.along, text: instruction(s), icon: iconKey(s) };
    });
    const clean = cleanSteps(steps, coords, cum, mode);
    const named = steps.filter((s) => streetName(s)).sort((a, b) => b.distance - a.distance)[0];
    // walking: use a steady 4.8 km/h if the server returns an unrealistic time
    const duration = mode === 'foot' ? Math.max(rt.duration, rt.distance / 1.33) : rt.duration;
    // v82: where other roads or paths cross a walking route (said in the «نابینا» mode)
    let junctions;
    if (mode === 'foot') {
      let jh = 0;
      const snapAlong = (p) => { const sn = snapToLine(p, coords, cum, jh); if (!(sn.dist <= 15)) return null; jh = sn.index; return sn.along; };
      try { junctions = routeJunctions(allSteps, snapAlong, clean.slice(1).map((st) => st.along), rt.distance); } catch { junctions = []; }
    }
    return { id: i, mode, coords, cum, steps: clean, distance: rt.distance, duration, via: named ? streetName(named) : '', truck, stops: via, ...(junctions ? { junctions } : {}) };
  });
  const out = [];
  for (const r of built) {
    if (out.length >= 3) break;
    if (out.some((a) => overlapShare(a, r) > 0.85)) continue; // the same road with another name: not a real choice
    out.push(r);
  }
  return out.map((r, i) => ({ ...r, id: i }));
}

// v59: more choice, asked for AFTER the first routes are on the screen (v58 made people wait for it).
// Returns the old routes (the very same objects, so the one picked stays picked) plus up to 3 in all, or null.
async function moreRoutes(base, from, to) {
  if (base.length >= 3) return null;
  const alt = await withTimeout(fetchValhallaAlts(from, to).catch(() => null), 15000);
  if (!alt?.routes?.length) return null;
  let extra;
  try { extra = buildRoutes(alt.routes, 'car', false); } catch { return null; }
  const out = [...base];
  for (const r of extra) {
    if (out.length >= 3) break;
    if (out.some((a) => overlapShare(a, r) > 0.85)) continue;
    out.push({ ...r, id: out.length });
  }
  return out.length > base.length ? out : null;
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
    // v85: Valhalla (trucks, other ways, offline) also sends the moment of leaving a roundabout: the exit was
    // already said with the roundabout itself, so this would be a second, wrong "turn right"
    if (t === 'exit roundabout' || t === 'exit rotary') continue;
    if (t !== 'arrive') {
      // real turn angle measured on the route itself
      const turn = angleDiff(headingAt(coords, cum, s.along - 35, 25), headingAt(coords, cum, s.along + 35, 25));
      // "continue / new name / keep straight" with no real bend: nothing to say
      if ((t === 'new name' || t === 'continue' || t === 'notification' || t === 'use lane' || (t === 'turn' && m === 'straight')) && Math.abs(turn) < 25) continue;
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
      const uturn = (x) => x.maneuver?.modifier === 'uturn';
      let j = i;
      while (!ring(s) && steps[j + 1] && !ring(steps[j + 1]) && steps[j + 1].leg === s.leg && !uturn(s) && !uturn(steps[j + 1]) && steps[j + 1].along - steps[j].along < minGap) j++; // v97: never over a stop or a U-turn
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
  // v60: three sound modes: 'voice' (words), 'chime' (only the bell), 'off'. Old 'kw-voice' false = off.
  const [soundMode, setSoundMode] = useStored('kw-sound', (() => { try { return localStorage.getItem('kw-voice') === 'false' ? 'off' : 'both'; } catch { return 'both'; } })()); // v98: a fresh install starts with «قسە و زەنگ» ('both')
  const voiceOn = soundMode !== 'off';
  useEffect(() => { setChimeOnly(soundMode === 'chime'); setChimeAlways(soundMode === 'both'); }, [soundMode]);
  // v63: four choices: speech / speech and bell / bell only / silent
  const SOUND_ORDER = ['voice', 'both', 'chime', 'off'];
  const nextSound = () => { const n = SOUND_ORDER[(SOUND_ORDER.indexOf(soundMode) + 1) % SOUND_ORDER.length]; setSoundMode(n); flash(n === 'voice' ? 'دەنگی ڕێنمایی چالاکە' : n === 'both' ? 'قسە و زەنگ پێکەوە' : n === 'chime' ? 'تەنها زەنگ، بەبێ قسە' : 'دەنگ کوژایەوە'); };
  // v60: where the voice goes in the Android app with Bluetooth: 'nav' = like music, the radio/music only gets quieter (default);
  // 'auto' = as a phone call (for cars that only play the phone while the stereo is on the radio)
  // v74: new setting (new key, so the stored old default 'nav' does not stay): 'smart' (default) = as music while
  // music plays from the phone, as a phone call when nothing plays (car on the radio); 'nav'; 'call'; 'phone'.
  // Whoever had picked «وەک تەلەفون» before keeps it.
  const [voiceOut, setVoiceOut] = useStored('kw-voice-out2', FIRST_VOICE_OUT); // v98: 'phone' on a fresh install
  const [theme, setTheme] = useStored('kw-theme', 'auto');
  const [mode, setMode] = useStored('kw-mode', 'car');
  const [stats, setStats] = useState(null); // admin: user numbers
  const [sat, setSat] = useStored('kw-sat', false); // aerial photo map
  // v58
  const [favs, setFavs] = useStored('kw-favs', []); // favourite places: { id, name, emoji, pos, address }
  const [view3d, setView3d] = useStored('kw-3d', false); // 3D view: tilted map, 3D buildings and mountains
  const [speedCfg, setSpeedCfg] = useStored('kw-speed', { tol: 5, announce: true, warn: true });
  const [trips, setTrips] = useStored('kw-trips', []); // { t, d (m), s (sec) } for the dashboard
  const [limitPulse, setLimitPulse] = useState(0);
  const KnAudio = useMemo(() => (NATIVE && window.Capacitor.isPluginAvailable?.('KnAudio') ? nativePlugin('KnAudio') : null), []); // only in app 1.3+
  // v45: no setting any more — with Bluetooth the voice goes to the car as a call (heard over radio or music), without it on the phone
  useEffect(() => { setVoiceRoute(KnAudio ? (VOICE_OUTS.some(([k]) => k === voiceOut) ? voiceOut : 'smart') : 'media', KnAudio); }, [KnAudio, voiceOut]);
  // v76: «خۆکار» (music playing -> as music, nothing playing -> as a call) needs an app that tells music apart (info.smart).
  // The app 1.13 does not: there 'smart' goes as a phone call whenever Bluetooth is connected, and the menu shows it so.
  const [smartApp, setSmartApp] = useState(false);
  useEffect(() => { if (KnAudio) voiceDevice().then((i) => setSmartApp(!!i?.smart)).catch(() => {}); }, [KnAudio]);
  const voiceOuts = smartApp ? VOICE_OUTS : VOICE_OUTS.filter(([k]) => k !== 'smart');
  const shownOut = !smartApp && voiceOut === 'smart' ? 'call' : voiceOut;
  // v74: plays one prompt where the voice goes now, and says where it went (for testing in the car)
  const testVoice = async () => {
    primeAudio();
    const dev = await voiceDevice(true).catch(() => null);
    const res = await say(['in_300', 'right'], { interrupt: true, force: true }).catch(() => null);
    const car = dev?.btName ? ` (${dev.btName})` : '';
    const r = res?.route;
    if (r === 'call' && res.toCar === false) flash('ئۆتۆمبێلەکە وەک تەلەفون وەری نەگرت، بۆیە لە بڵندگۆی مۆبایل وترا', 'warn');
    else if (r === 'call' || (r === 'auto' && dev?.bluetooth)) flash(`وەک تەلەفون نێردرا بۆ ئۆتۆمبێل${car}`);
    else if (r === 'phone' || r === 'phoneauto') flash('لە بڵندگۆی مۆبایلەکە وترا');
    else if (r === 'media' && dev?.bluetooth) flash(`وەک مۆسیقا نێردرا بۆ بلوتوس${car}. ئەگەر نەتبیست، «وەک تەلەفون» هەڵبژێرە`);
    else if (r === 'media' || r === 'web') flash('لە مۆبایلەکە وترا (بلوتوس نەبەستراوە)');
    else flash('دەنگی تاقیکردنەوە لێدرا');
  };
  // v54: in the new Android app the phone itself speaks the trip while the screen is locked (KnNav).
  // While it holds the trip and the page is hidden, the page says nothing, so nothing is said twice.
  const KnNav = useMemo(() => (NATIVE && KnAudio && window.Capacitor.isPluginAvailable?.('KnNav') ? nativePlugin('KnNav') : null), [KnAudio]);
  const navArmed = useRef(false);
  const knLimits = useRef(false); // v66: the installed app says the speed limits itself while locked (app 1.10+)
  // v73: without a route too: the phone holds the reports around the car (KnNav.watch) and warns for them itself
  const watchArmed = useRef(false);
  const knFree = useRef(false); // the installed app also says the speed limits itself while locked without a route (1.12+)
  const pageQuiet = () => (navArmed.current || watchArmed.current) && typeof document !== 'undefined' && document.visibilityState === 'hidden';
  // v73: while hidden, the phone says the speed limits itself (with or without a route)
  const nativeLimits = () => pageQuiet() && (navNow.current ? knLimits.current : knFree.current);
  const speakNav = (keys, on) => { if (on && !pageQuiet()) say(keys); };
  const [showAdded, setShowAdded] = useState(false); // admin: list of cameras/bumps/checkpoints people added
  const [vehicle, setVehicle] = useStored('kw-vehicle', 'sedan');
  useEffect(() => { if (!VEHICLES[vehicle]) setVehicle('sedan'); }, [vehicle]); // e.g. the removed pickup

  // ui
  const [sheet, setSheet] = useState('home'); // home | search | place | routes | nav | report | arrived | menu
  const sheetRef = useRef(sheet); sheetRef.current = sheet;
  const checkWeatherRef = useRef(null);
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
  const [routeSets, setRouteSets] = useState(EMPTY_SETS); // arrays, or 'loading' / 'error'
  const [routeIdx, setRouteIdx] = useState(0);

  // navigation
  const [nav, setNav] = useState(null);
  const [follow, setFollow] = useState(true);
  const [demo, setDemo] = useState(false);
  const spoken = useRef({});
  const lastReroute = useRef(0);
  const rerouteFails = useRef(0);
  const alerted = useRef({});
  const hideSaid = useRef(null); // v77: spoken/alerted at the moment the page was hidden during a trip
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

  const [clockTick, setClockTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setClockTick((n) => n + 1), 60000); return () => clearInterval(t); }, []);
  // automatic: dark from sunset to sunrise where you are (e.g. 16:47 in December, 19:17 in June in Sulaymaniyah)
  const sunAt = pos || DEFAULT_CENTER;
  const night = (() => { const now = Date.now(); const t = sunTimes(now, sunAt[0], sunAt[1]); return now < t.rise || now > t.set; })();
  const dark = theme === 'dark' || (theme === 'auto' && night);
  // v91: in the blind mode a message on screen is also said (a screen reader would not read it, and a blind person
  // can't see it), unless the app already said something about it just before or just after
  const modeRef = useRef(mode); modeRef.current = mode;
  const flashSaid = useRef({ text: '', at: 0 });
  const lastToast = useRef({ text: '', t: 0 });
  const flash = useCallback((text, kind = 'ok', opts) => {
    // v91: the same message again within 8 s is not shown again (a screen reader would read it every time)
    if (lastToast.current.text === text && Date.now() - lastToast.current.t < 8000) return;
    lastToast.current = { text, t: Date.now() };
    setToast({ text, kind, t: Date.now() });
    if (modeRef.current !== 'blind' || !text || opts?.quiet) return; // quiet: the caller says it itself
    const at = Date.now();
    // the same message again within 30 s (e.g. "GPS is not answering", which the phone can report every few seconds) is not said again
    const F = flashSaid.current;
    if (F.text === text && at - F.at < 30000) return;
    setTimeout(() => { if (lastSpokeAt() < at - 1200) { flashSaid.current = { text, at }; say([`txt:${text}`], { force: true, patient: true }); } }, 450);
  }, []);
  // v91: a window over the page (menu, news): a screen reader goes into it when it opens, and back to where it was after
  const dialogPrev = useRef(null);
  const dialogFocus = useCallback((node) => {
    if (node) {
      dialogPrev.current = document.activeElement;
      setTimeout(() => { try { node.focus({ preventScroll: true }); } catch { /* ignore */ } }, 50);
    } else {
      const back = dialogPrev.current; dialogPrev.current = null;
      setTimeout(() => { try { if (back && document.contains(back)) back.focus({ preventScroll: true }); } catch { /* ignore */ } }, 50);
    }
  }, []);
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
  const myReports = useMemo(() => reports.filter((r) => Date.now() - r.t < (REPORT_TTL[r.type] || 6) * 3600e3), [reports, clockTick]); // eslint-disable-line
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
  // v46: newest waiting-time report within 150 m of a checkpoint
  const submitWaitRef = useRef(null);
  const waitAt = useMemo(() => {
    const now = Date.now();
    const list = cloud.items.filter((r) => r.type === 'wait' && r.expiresAt > now);
    return (p) => {
      let best = null;
      for (const r of list) if (haversine(r.pos, p) < 150 && (!best || r.t > best.t)) best = r;
      return best && { sub: best.sub, mins: Math.max(0, Math.round((now - best.t) / 60000)) };
    };
  }, [cloud, clockTick]); // eslint-disable-line
  const liveReports = useMemo(() => {
    const now = Date.now();
    // cameras and bumps can never be removed for everyone by votes (only hidden on one phone); temporary reports vanish after 2 'gone' votes
    const hiddenSet = new Set(hidden);
    // v46: things hidden on this phone or removed by the admin stay hidden for shared reports too;
    // checkpoint waiting times are not drawn as their own pins (they show on the checkpoint's card)
    const cloudLive = cloud.items.filter((r) => r.type !== 'wait' && r.expiresAt > now && !hiddenSet.has(r.id) && !removed.has(`cloud:${r.fid}`) && !removed.has(hazardKey(r))
      && (PERMANENT.includes(r.type) || r.down < Math.max(2, r.up + 1)))
      .sort((a, b) => (b.up - b.down) - (a.up - a.down) || b.t - a.t);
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
    cloudLive.forEach((x) => { if (!near(x)) put(x); }); // two people reporting the same thing: show it once
    myReports.forEach((x) => { if (!near(x)) put(x); });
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
  }, [myReports, shipped, hidden, osmHaz, osmOn, cloud, removed, edits, clockTick]); // eslint-disable-line

  /* ----- v58: what is on every route, and which one is best ----- */
  const showingRoutes = !nav && sheet === 'routes';
  const routeInfo = useMemo(() => {
    if (!routes.length || !showingRoutes) return { list: [], best: 0, fastest: 0, shortest: 0 };
    // v59: only reports that can change which route is better (cameras, bumps and police are left out: there are
    // thousands of them and they never change the choice)
    const rel = liveReports.filter((r) => ROUTE_PENALTY[r.type] > 0 && r.type !== 'bump');
    const list = routes.map((r) => {
      let s = 90, w = 180, n = -90, e = -180;
      for (const [la, ln] of r.coords) { if (la < s) s = la; if (la > n) n = la; if (ln < w) w = ln; if (ln > e) e = ln; }
      const pad = 0.002;
      const counts = {}; let pen = 0;
      for (const rep of rel) {
        const [la, ln] = rep.pos;
        if (la < s - pad || la > n + pad || ln < w - pad || ln > e + pad) continue;
        if (distToRoute(rep.pos, r) > 35) continue;
        counts[rep.type] = (counts[rep.type] || 0) + 1;
        pen += ROUTE_PENALTY[rep.type];
        if (rep.type === 'checkpoint') { const wt = waitAt(rep.pos); const k = wt ? WAIT_SUBS.indexOf(wt.sub) : -1; if (k >= 0) pen += WAIT_MINUTES[k] * 60; }
      }
      return { counts, pen, score: r.duration + pen };
    });
    const argmin = (f) => list.reduce((b, x, i) => (f(i) < f(b) ? i : b), 0);
    return { list, best: argmin((i) => list[i].score), fastest: argmin((i) => routes[i].duration), shortest: argmin((i) => routes[i].distance) };
  }, [routes, liveReports, waitAt, showingRoutes]);
  // a new set of routes: start on the best one (the user can still tap another)
  const pickedFor = useRef(null);
  const manualPick = useRef(false); // the user tapped a route themselves: more routes arriving later don't change it
  useEffect(() => {
    if (!routes.length || !showingRoutes || pickedFor.current === routes) return;
    const prev = pickedFor.current;
    pickedFor.current = routes;
    const grew = prev && prev.length < routes.length && prev.every((r, i) => routes[i] === r);
    if (grew && manualPick.current) return;
    setRouteIdx(routeInfo.best);
  }, [routes, routeInfo.best, showingRoutes]);
  const pickRoute = (i) => { manualPick.current = true; setRouteIdx(i); };
  const bestReason = (() => {
    const { best, fastest, list } = routeInfo;
    if (!list.length || best === fastest) return '';
    const c = list[fastest].counts;
    // v77: each word carries its own «ی» (it was added once after the last word: «قەرەباڵغیی»)
    const why = [c.closure && 'داخراوی', c.traffic && 'قەرەباڵغی', c.crash && 'ڕووداوی', c.checkpoint && 'خاڵی پشکنینی'].filter(Boolean);
    return why.length ? `خێراترین ڕێگا ${why.join(' و ')} تێدایە، بۆیە ئەمە باشترە` : '';
  })();

  /* ----- keep floating buttons right above whatever panel is open ----- */
  const rootRef = useRef(null);
  const [panelH, setPanelH] = useState(0);
  // v63: 'hidden' = the panel moved down out of the way (only a thin bar stays); remembered for next time
  const [homeMode, setHomeModeRaw] = useState(() => { try { return localStorage.getItem('kw-home-hidden') === '1' ? 'hidden' : 'normal'; } catch { return 'normal'; } }); // hidden | mini | normal | open
  const setHomeMode = useCallback((m) => { setHomeModeRaw(m); try { localStorage.setItem('kw-home-hidden', m === 'hidden' ? '1' : '0'); } catch { /* private mode */ } }, []);
  const [styleOpen, setStyleOpen] = useState(false); // v60: the map style card (normal / satellite / 3D, light / dark), on every screen
  useEffect(() => { setStyleOpen(false); }, [sheet]);
  useEffect(() => {
    const root = rootRef.current; if (!root) return;
    const panel = root.querySelector('.kw-sheet, .kw-navbar');
    const apply = () => {
      // v81: phones held sideways also have the panel at the side (style.css), so it does not push the map or the buttons up
      const desktop = window.innerWidth >= 900 || !!window.matchMedia?.('(orientation: landscape) and (max-height: 520px)').matches;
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
  }, [sheet, homeMode, recents.length, favs.length, trips.length, !!nav]); // eslint-disable-line

  const osmBusy = useRef(0);
  const [osmState, setOsmState] = useState('');
  const loadOsmArea = useCallback((bbox, center) => {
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
  // v46: first try the whole of Iraq in one small daily file (/api/hazards); only if that fails, ask for the area on screen
  const loadOsm = useCallback((bbox, center) => {
    const nat = +localStorage.getItem('kw-haz-national') || 0;
    if (Date.now() - nat < 864e5) return; // the whole country is fresh (less than a day old)
    if (Date.now() - osmBusy.current < 45000) return;
    if (Date.now() - (+localStorage.getItem('kw-haz-national-try') || 0) > 15 * 60e3) {
      try { localStorage.setItem('kw-haz-national-try', String(Date.now())); } catch { /* full */ }
      osmBusy.current = Date.now();
      setOsmState('loading');
      fetch('/api/hazards').then((r) => (r.ok ? r.json() : Promise.reject(new Error('hazards')))).then((d) => {
        const items = (d.items || []).map((x) => x && Array.isArray(x.p) && ({ id: String(x.i), type: x.t === 'c' ? 'camera' : 'bump', sub: x.t === 'c' ? 'کامێرای خێرایی' : 'تاسە', ...(x.t === 'c' && x.l > 0 && x.l <= 140 ? { limit: x.l } : {}), pos: [+x.p[0], +x.p[1]], t: 0, source: 'osm' })).filter(Boolean);
        if (items.length < 50) throw new Error('too few');
        const v = { at: center, t: Date.now(), national: true, items };
        setOsmHaz(v); setOsmState('ok');
        // v74: a full phone storage no longer throws the downloaded cameras away; "fresh for a day" is only noted when they were saved
        try { localStorage.setItem('kw-osm-haz', JSON.stringify(v)); localStorage.setItem('kw-haz-national', String(Date.now())); } catch { /* full */ }
      }).catch(() => { osmBusy.current = 0; try { localStorage.setItem('kw-haz-national-try', String(Date.now())); } catch { /* full */ } loadOsmArea(bbox, center); });
      return;
    }
    loadOsmArea(bbox, center);
  }, []); // eslint-disable-line

  /* ----- create the map once ----- */
  const handlersRef = useRef({});
  // v81: a phone, tablet or browser that cannot draw the map (WebGL off or not there: some old Android tablets,
  // a browser with hardware acceleration turned off) used to stop the whole app with an error screen. Now only the
  // map is missing, with a note and a retry button; search, reports and the menu keep working.
  const [mapFail, setMapFail] = useState(false);
  useEffect(() => {
    try {
      M.current = createMap(mapEl.current, DEFAULT_CENTER, {
        onUserMove: () => handlersRef.current.onUserMove?.(),
        onLongPress: (p) => handlersRef.current.onLongPress?.(p),
        onRouteClick: (i) => handlersRef.current.onRouteClick?.(i),
        onViewMove: (c) => handlersRef.current.onViewMove?.(c), // v43: was missing, so markers only showed near the GPS point
      });
    } catch (e) {
      console.warn('map could not start', e);
      M.current = null; setMapFail(true);
    }
    return () => { M.current?.destroy(); M.current = null; };
  }, []);

  const [voiceInfo, setVoiceInfo] = useState({ total: 0, ready: 0 });
  useEffect(() => { loadVoice().then(() => setVoiceInfo(voiceStats())); }, [sheet]);

  // ----- v94: the Kurdish voice of the blind mode (kuvoice.js). Nothing of it is loaded outside the blind mode. -----
  const kvMod = useRef(null);
  const [kv, setKv] = useState(null); // its state, while the blind mode is on
  useEffect(() => {
    if (mode !== 'blind') { kvMod.current?.kvActive(false); setKurdishVoice(null); setKv(null); return; }
    let unsub = null, gone = false;
    import('./kuvoice.js').then((m) => {
      if (gone) return;
      kvMod.current = m;
      m.kvActive(true);
      // v96: on at once (the app's own server makes each new piece; the download is only for use without internet)
      setKurdishVoice(m.kvPlan);
      unsub = m.kvSubscribe(setKv);
      // the fixed sentences, made once after the download: the guidance sentences with no recording first
      loadVoice().then(() => {
        const fixed = Object.entries(TEXT).filter(([k]) => !hasClip(k)).map(([, t]) => t);
        const more = ['دۆخی نابینا چالاک کرا', 'ڕێگا نەدۆزرایەوە، دووبارە هەوڵ بدەرەوە', 'یەکەم', 'دووەم', 'سێیەم', 'شوێنی ئێستات', 'نزیکترین شوێن', 'ئەم شوێنە'];
        for (let i = 1; i <= 12; i++) more.push(`لە کاتژمێر ${i}`);
        for (let i = 1; i <= 10; i++) more.push(`${i} ئەنجام دۆزرایەوە`);
        const dists = [];
        for (let m2 = 10; m2 < 1000; m2 += 10) dists.push(`${m2} مەتر`);
        for (let k = 10; k <= 50; k++) dists.push(`${(k / 10).toFixed(1)} کیلۆمەتر`);
        m.kvBank([...fixed, ...more], dists); // the distances last
      });
    }).catch(() => {});
    return () => { gone = true; unsub?.(); };
  }, [mode]);
  const kvArm = useRef(0);
  const kvSaid = useRef(-1);
  useEffect(() => { // the download is said as it goes (every quarter), and when it ends
    if (!kv || mode !== 'blind') return;
    if (kv.status === 'downloading') {
      const q = Math.floor(kv.progress * 4);
      if (q > kvSaid.current && q > 0 && q < 4) { kvSaid.current = q; say([`txt:داگرتنی دەنگی کوردی: ${q * 25} لە سەد`], { force: true }); }
    } else if (kv.status === 'ready' && kvSaid.current >= 0) { kvSaid.current = -1; say(['txt:دەنگی کوردی ئامادەیە. ئەو ڕستانەی بە عەرەبی دەگوترا، کەم کەم بە کوردی دەگوترێن'], { force: true }); }
    else if (kv.status === 'error' && kvSaid.current >= 0) { kvSaid.current = -1; flash('دەنگی کوردی دانەبەزی. دواتر دووبارە هەوڵ بدەرەوە، لە شوێنی خۆی بەردەوام دەبێت', 'warn'); }
  }, [kv]); // eslint-disable-line
  // first tap: what it is and its size; a second tap within 8 s starts it (the same as the stop button)
  const kvStart = () => {
    const m = kvMod.current;
    if (!m || !kv) return;
    if (kv.status === 'downloading' || kv.status === 'checking') { say([`txt:داگرتنی دەنگی کوردی: ${Math.round(kv.progress * 100)} لە سەد`], { interrupt: true, force: true }); return; }
    if (Date.now() - kvArm.current > 8000) {
      kvArm.current = Date.now();
      const cell = navigator.connection?.type === 'cellular';
      say([`txt:دەنگی کوردی ${m.KV_MB} مێگابایتە و تەنها جارێک دادەبەزێت، پاشان بێ ئینتەرنێتیش کار دەکات. باشترە بە Wi-Fi بێت${cell ? '، ئێستا بە داتای مۆبایلیت' : ''}. بۆ دەستپێکردن، دووبارە دەستی لێ بدە`], { interrupt: true, force: true });
      return;
    }
    kvArm.current = 0; kvSaid.current = 0;
    say(['txt:داگرتن دەستی پێکرد'], { interrupt: true, force: true });
    m.kvDownload();
  };
  const kvListen = async () => {
    const m = kvMod.current;
    if (!m) return;
    flash('نموونەی دەنگ دروست دەکرێت…', 'ok', { quiet: true });
    const b = await m.kvSample('سڵاو، من دەنگی کوردیی کورد نەخشەم. شوێنی ئێستات: شەقامی سالم.');
    if (!b) { flash('نموونەکە دروست نەکرا', 'warn'); return; }
    const a = new Audio(URL.createObjectURL(b)); a.play().catch(() => {});
  };

  useEffect(() => { M.current?.setTheme(dark ? 'dark' : 'light'); document.documentElement.dataset.theme = dark ? 'dark' : 'light'; if (!sat) M.current?.setSatellite(false); }, [dark]); // eslint-disable-line
  useEffect(() => { M.current?.setSatellite(sat); if (!sat) M.current?.setTheme(dark ? 'dark' : 'light'); }, [sat]); // eslint-disable-line
  useEffect(() => { M.current?.set3d(view3d); }, [view3d]);

  const dropPin = useCallback(async (p) => {
    if (nav) return;
    navigator.vibrate?.(30);
    setPlace({ name: '…', address: '', pos: p });
    setSavingFor(null); // v59: a pin dropped while choosing home/work/favourite: the place card's buttons save it
    setRouteSets(EMPTY_SETS);
    setSheet('place');
    const info = await reverseGeocode(p);
    setPlace((cur) => (cur && cur.pos === p ? { ...info, pos: p } : cur));
    // saved as home/work (or routed to) before the name arrived: give those the real name too
    const fix = (x) => (x && x.pos === p && x.name === '…' ? { ...x, ...info, pos: p } : x);
    setPlaces((ps) => ({ home: fix(ps.home), work: fix(ps.work) }));
    setRecents((rs) => rs.map(fix));
    setFavs((fs) => fs.map((f) => (f.pos === p && (f.name === '…' || f.name === 'شوێنی دڵخواز') ? { ...f, name: info.name, address: info.address } : f)));
  }, [nav]);
  handlersRef.current = {
    onUserMove: () => { setFollow(false); lastTouch.current = Date.now(); },
    onViewMove: (c) => setViewAt(c),
    onLongPress: dropPin,
    onRouteClick: (i) => i != null && pickRoute(+i),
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
    else M.current.setRoutes(sheet === 'routes' ? routes : [], routeIdx, mode === 'blind' ? 'foot' : mode); // v82: the blind mode's routes are walking routes
  }, [place, routes, routeIdx, nav, navView, sheet, mode]);

  // fit preview
  useEffect(() => { if (!nav && sheet === 'routes' && routes.length) M.current?.fitRoutes(routes); }, [routes, nav, sheet]);
  // v58: time bubbles on the routes, each where that route runs apart from the others
  useEffect(() => {
    if (!M.current) return;
    if (nav || sheet !== 'routes' || routes.length < 2) { M.current.setRouteLabels([]); return; }
    const spot = (i) => {
      const r = routes[i]; const total = r.cum[r.cum.length - 1];
      for (const f of [0.5, 0.38, 0.62, 0.28, 0.72, 0.18, 0.82]) {
        const p = pointAlong(r.coords, r.cum, total * f).p;
        if (routes.every((o, j) => j === i || distToRoute(p, o) > 120)) return p;
      }
      return pointAlong(r.coords, r.cum, total * 0.5).p;
    };
    M.current.setRouteLabels(routes.map((r, i) => ({ idx: i, pos: spot(i), text: fmtDuration(r.duration), sub: i === routeInfo.best ? 'باشترین' : '', active: i === routeIdx, best: i === routeInfo.best })));
  }, [routes, routeIdx, nav, sheet, routeInfo.best]);
  useEffect(() => { if (sheet === 'routes' && mode === 'car' && routes[routeIdx]) checkWeatherRef.current?.(routes[routeIdx]); }, [sheet, mode, routes, routeIdx]);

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

  // traffic: 1 km of the road painted red (500 m each side of the report, following the road)
  const trafficLines = useRef(new Map()); // report id -> coords
  const trafficTried = useRef(new Map()); // report id -> { at: last try that found no road, n: tries, net: last ask to the OSM server }
  const [trafficTick, setTrafficTick] = useState(0);
  useEffect(() => {
    const items = visibleReports.filter((r) => r.type === 'traffic');
    const keep = new Set(items.map((r) => r.id));
    for (const id of trafficLines.current.keys()) if (!keep.has(id)) trafficLines.current.delete(id);
    const now = Date.now();
    items.forEach((r) => {
      if (trafficLines.current.has(r.id)) return;
      const tr = trafficTried.current.get(r.id) || { at: 0, n: 0, net: 0 };
      if (now - tr.at < 2500) return; // tried a moment ago: wait for the map to load its pieces
      trafficLines.current.set(r.id, []); // working on it
      const route = nav?.route;
      if (route) { // on my route: use the route itself
        const sn = snapToLine(r.pos, route.coords, route.cum);
        if (sn.dist < 25) { trafficLines.current.set(r.id, sliceLine(route.coords, route.cum, sn.along - 500, sn.along + 500)); return; }
      }
      // v70: the road from the map itself first (instant, no internet). The old way asked an OpenStreetMap server,
      // which is often slow or busy, and then the road never turned red.
      const own = M.current?.roadAround?.(r.pos, 500);
      if (own && own.length > 2) { trafficLines.current.set(r.id, own); trafficTried.current.delete(r.id); return; }
      // not on the map yet (still loading): look again in a few seconds; the OSM server only after 5 tries, then once a minute
      const next = { at: now, n: tr.n + 1, net: tr.net };
      trafficTried.current.set(r.id, next);
      if (next.n < 5 || now - tr.net < 60000) { trafficLines.current.delete(r.id); return; }
      next.net = now;
      roadAround(r.pos, 500).then((c) => {
        if (!trafficLines.current.has(r.id)) return;
        if (c && c.length > 1) { trafficLines.current.set(r.id, c); setTrafficTick((t) => t + 1); } else trafficLines.current.delete(r.id);
      }).catch(() => trafficLines.current.delete(r.id));
    });
    M.current?.setTraffic([...trafficLines.current.values()]);
  }, [visibleReports, trafficTick]); // eslint-disable-line
  // v70: a jam whose road was not found yet (map still loading, no internet): look again every 3 s
  useEffect(() => {
    const t = setInterval(() => {
      if (visibleReports.some((r) => r.type === 'traffic' && !trafficLines.current.has(r.id) && trafficTried.current.has(r.id))) setTrafficTick((x) => x + 1);
    }, 3000);
    return () => clearInterval(t);
  }, [visibleReports]);

  // reports
  useEffect(() => {
    M.current?.setReports(visibleReports, (r) => {
      const t = reportById[r.type];
      const mins = Math.round((Date.now() - r.t) / 60000);
      const w = r.type === 'checkpoint' ? waitAt(r.pos) : null;
      const waitHtml = r.type === 'checkpoint'
        ? `<div class="kw-pop-wait">${w ? `<em>⏱ ${esc(w.sub)} · ${w.mins < 1 ? 'ئێستا' : `${w.mins} خولەک لەمەوبەر`}</em>` : ''}<small>چەندە وەستان هەیە ئێستا؟</small><div>${WAIT_SUBS.map((x, i) => `<button data-act="wait" data-n="${i}" data-id="${esc(r.id)}" data-type="checkpoint">${esc(x)}</button>`).join('')}</div></div>`
        : '';
      return {
        html: r.type === 'traffic'
          ? `<div class="kw-traf"><span class="kw-traf-ring"></span>${TRAFFIC_SVG}</div>`
          : r.type === 'camera'
          ? `<div class="kw-cam2"><div class="kw-cam2-pin"></div>${CAM_SVG}${r.limit ? `<span class="kw-cam2-lim">${esc(r.limit)}</span>` : ''}</div>`
          : `<div class="kw-report ${r.type === 'bump' ? 'kw-bump' : ''} ${r.type === 'checkpoint' ? 'kw-fill' : ''}" style="--c:${t?.color || '#f59e0b'}">${r.type === 'crash' ? crashSvg('#ef4444', '#fff', 32) : t?.glyph || '⚠️'}</div>`,
        popup: `<div class="kw-pop"><b>${t?.label || ''}${r.limit ? ` · ${esc(r.limit)} km/h` : ''}</b>${r.sub ? `<span>${esc(r.sub)}</span>` : ''}<small>${r.source === 'cloud' ? `${mins < 1 ? 'ئێستا' : mins < 120 ? `${mins} خولەک لەمەوبەر` : 'هاوبەش'} · 👍 ${esc(r.up)} · 👎 ${esc(r.down)}` : r.source === 'outbox' ? 'لەسەر مۆبایلەکەتە، کاتێک ئینتەرنێت گەڕایەوە دەنێردرێت' : r.source === 'osm' ? 'لە OpenStreetMap' : r.shipped ? 'هەمیشەیی' : PERMANENT.includes(r.type) ? 'دانراوە لەلایەن تۆوە' : mins < 1 ? 'ئێستا' : `${mins} خولەک لەمەوبەر`}${r.source !== 'cloud' && r.up ? ` · 👍 ${esc(r.up)}` : ''}</small>${waitHtml}<div class="kw-pop-actions">${!isAdmin && ((r.source === 'cloud' && isMine(r.fid)) || r.source === 'outbox') ? `<button class="kw-pop-del" data-act="mine" data-id="${esc(r.id)}" data-type="${esc(r.type)}">🗑 سڕینەوە بۆ هەمووان</button>` : ''}${isAdmin ? `${r.type === 'camera' ? `<button class="kw-pop-edit" data-act="limit" data-id="${esc(r.id)}" data-type="camera">✏️ گۆڕینی سنووری خێرایی</button>` : ''}<button class="kw-pop-del" data-act="del" data-id="${esc(r.id)}" data-type="${esc(r.type)}">🗑 سڕینەوە بۆ هەمووان</button>` : ''}<button data-act="up" data-id="${esc(r.id)}" data-type="${esc(r.type)}">هێشتا هەیە</button><button data-act="gone" data-id="${esc(r.id)}" data-type="${esc(r.type)}">${PERMANENT.includes(r.type) ? 'لای من بیشارەوە' : 'نەماوە'}</button></div></div>`,
      };
    });
  }, [visibleReports, isAdmin, waitAt]);
  useEffect(() => {
    const onClick = (e) => {
      const b = e.target.closest?.('.kw-pop-actions button, .kw-pop-wait button'); if (!b) return;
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
      if (b.dataset.act === 'mine') { // v68: the person who added it removes it for everyone
        const r = adminRef.current.list.find(same); if (!r) return;
        if (!window.confirm('ئەمە بۆ هەموو بەکارهێنەران دەسڕێتەوە. دڵنیایت؟')) return;
        if (r.source === 'outbox') { removeQueued(r.t); flash('لابرا ✓'); }
        else {
          setHidden((h) => [...h, id]); // gone from this phone at once
          removeMine(r.fid).then(() => flash('بۆ هەمووان سڕایەوە ✓'))
            .catch((e) => { setHidden((h) => h.filter((x) => x !== id)); flash(/permission/i.test(String(e?.code || e)) ? 'نەسڕایەوە — Rulesـی Firebase هێشتا نوێ نەکراوەتەوە' : 'نەسڕایەوە — ئینتەرنێت بپشکنە', 'err'); });
        }
        M.current?.closePopups();
        return;
      }
      if (b.dataset.act === 'wait') { // v46: how long is the wait at this checkpoint now
        const r = adminRef.current.list.find(same); if (!r) return;
        submitWaitRef.current?.(r.pos, +b.dataset.n);
        M.current?.closePopups();
        return;
      }
      if (id.startsWith('f')) { // shared report: vote for everyone
        const type = b.dataset.type;
        const permanent = PERMANENT.includes(type);
        const fid = id.slice(1);
        const cur = adminRef.current.list.find(same);
        if (b.dataset.act !== 'up') setHidden((h) => [...h, id]);
        if (b.dataset.act === 'up' || !permanent) {
          if (alreadyVoted(fid)) flash(b.dataset.act === 'up' ? 'پێشتر دەنگت داوە بۆ ئەمە' : 'لای تۆ شاردرایەوە');
          else voteReport(fid, b.dataset.act === 'up' ? 'up' : 'down', b.dataset.act === 'up' && !permanent ? (REPORT_TTL[type] || 6) * 3600e3 : 0, cur?.expiresAt || 0)
            .then(() => flash(b.dataset.act === 'up' ? 'سوپاس! بۆ هەمووان نوێ کرایەوە' : 'سوپاس! دەنگەکەت تۆمار کرا'))
            .catch(() => flash('دەنگەکە نەنێردرا — ئینتەرنێت بپشکنە', 'err'));
        } else flash('تەنها لای تۆ شاردرایەوە');
      } else if (b.dataset.act === 'up') { setReports((rs) => rs.map((r) => (same(r) ? { ...r, up: (r.up || 0) + 1, t: PERMANENT.includes(r.type) ? r.t : Date.now() } : r))); flash('سوپاس! ڕاپۆرتەکە نوێ کرایەوە'); }
      else {
        // v79: a report of mine that still waits for internet is taken out of the queue, not only hidden here
        const q = adminRef.current.list.find(same);
        if (q?.source === 'outbox') { removeQueued(q.t); flash('لابرا ✓'); M.current?.closePopups(); return; }
        setReports((rs) => rs.filter((r) => !same(r))); if (/^[so]/.test(id)) setHidden((h) => [...h, id]); flash(/^[so]/.test(id) ? 'تەنها لای تۆ شاردرایەوە' : 'ڕاپۆرتەکە لابرا'); }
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
  const lastMoveAt = useRef(Date.now());
  const gpsAcc = useRef(null); // v88: accuracy of the last GPS fix, in metres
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
    if (gpsSpeed * 3.6 >= (navNow.current?.route?.mode === 'foot' ? 2 : 5)) lastMoveAt.current = Date.now(); // v85: walking counts too. v74: also at a steady speed (cruise control), not only when the number changes
    if (!prev || haversine(prev, p) > 1.5) lastFix.current = p;
    setPos(p);
  }, []);

  const watchId = useRef(null);
  const watchKind = useRef(null); // v74: 'bg' (Android plugin) or 'web' (browser GPS), so each is stopped the right way
  const stopGpsWatch = () => {
    const id = watchId.current; if (id == null) return;
    if (watchKind.current === 'web') { try { navigator.geolocation.clearWatch(id); } catch { /* ignore */ } }
    else if (id !== 'native' && BgGeo) { try { Promise.resolve(BgGeo.removeWatcher({ id })).catch(() => {}); } catch { /* ignore */ } }
    watchId.current = null; watchKind.current = null;
  };
  const startGps = useCallback((recenter = true) => {
    if (!navigator.geolocation) { setGpsState('error'); flash('ئەم وێبگەڕە GPSـی نییە', 'err'); return; }
    if (recenter) setFollow(true);
    if (watchId.current != null) return;
    setGpsState('asking');
    if (BgGeo) { // Android app: GPS that keeps working in the background / with the phone locked
      watchId.current = 'native'; watchKind.current = 'bg';
      let started;
      try { started = BgGeo.addWatcher({
        backgroundTitle: 'Kurd Nakhsha لە کاردایە',
        backgroundMessage: 'ئاگاداری کامێرا و تاسە و ڕێنمایی چالاکە',
        requestPermissions: true, stale: false, distanceFilter: 0,
      }, (loc, err) => {
        if (err) {
          setGpsState(err.code === 'NOT_AUTHORIZED' ? 'denied' : 'error');
          // v74: no watcher runs after this error, so free the slot: the GPS button or coming back to the app starts a new one
          if (err.code === 'NOT_AUTHORIZED') stopGpsWatch();
          if (err.code === 'NOT_AUTHORIZED') { flash('مۆڵەتی شوێن بدە بە ئەپەکە', 'err'); if (window.confirm('ئەپەکە پێویستی بە شوێنەکەتە. ڕێکخستنەکان بکرێتەوە؟')) BgGeo.openSettings(); }
          return;
        }
        if (!loc) return;
        setGpsState('ok');
        lastFixAt.current = Date.now(); gpsLostSaid.current = false; // the GPS answered: not lost (even if this fix is rough)
        gpsAcc.current = loc.accuracy ?? null; // v88: how exact this fix is (the blind mode trusts only exact ones)
        if (loc.accuracy > 80 && lastFix.current) return;
        if (!demoRef.current) handleFix([loc.latitude, loc.longitude], loc.bearing, loc.speed);
      }); } catch (e) { started = Promise.reject(e); }
      Promise.resolve(started).then((id) => { if (watchId.current === 'native') watchId.current = id || 'native'; }).catch((e) => { nativeDiag.err = String(e?.message || e || 'error').slice(0, 60); watchId.current = null; watchKind.current = null; startGpsWeb(); });
      return;
    }
    startGpsWeb();
  }, [handleFix, flash]); // eslint-disable-line
  function startGpsWeb() { // the browser's own GPS (website, or if the Android plugin failed)
    if (watchId.current != null) return;
    watchKind.current = 'web';
    watchId.current = navigator.geolocation.watchPosition(
      (p) => {
        setGpsState('ok');
        // a very rough fix (tunnel, between tall buildings) would throw the car off the route: wait for a better one
        lastFixAt.current = Date.now(); gpsLostSaid.current = false; // the GPS answered: not lost (even if this fix is rough)
        gpsAcc.current = p.coords.accuracy ?? null;
        if (p.coords.accuracy > 80 && lastFix.current) return;
        if (!demoRef.current) handleFix([p.coords.latitude, p.coords.longitude], p.coords.heading, p.coords.speed);
      },
      (e) => {
        // v91: a timeout while fixes still come in (the phone reports one now and then) is not "the GPS is not answering"
        if (e.code !== 1 && lastFixAt.current && Date.now() - lastFixAt.current < 15000) return;
        setGpsState(e.code === 1 ? 'denied' : 'error'); if (e.code === 1) stopGpsWatch(); flash(e.code === 1 ? 'مۆڵەتی شوێن بدە بە ئەپەکە (Settings › Location)' : 'GPS وەڵام نادات…', 'err');
      },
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
      if (BgGeo && window.confirm('بۆ ئەوەی ئەپەکە لە پشتەوە کار بکات و زەنگی کامێرا لێبدات، Notification چالاک بکە.\n\nڕێکخستنەکانی ئەپەکە بکرێتەوە؟ (Notifications ← Allow)')) {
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

  useEffect(() => { if (speed >= (navNow.current?.route?.mode === 'foot' ? 2 : 5)) lastMoveAt.current = Date.now(); }, [speed]);
  const navNow = useRef(null); navNow.current = nav;
  useEffect(() => {
    if (!BgGeo) return;
    const t = setInterval(() => {
      // v73: while the phone warns by itself (app 1.12+), the GPS stays on for 30 minutes of standing still (a long checkpoint)
      const idle = document.visibilityState === 'hidden' && !navNow.current && Date.now() - lastMoveAt.current > (watchArmed.current ? 30 : 15) * 60000;
      if (!idle || watchId.current == null || watchId.current === 'native') return;
      // v78: the GPS keeps the app running in the background: not stopped while the Iraq map is downloading
      Promise.resolve(offlineSupported ? offlineStatus() : null).catch(() => null).then((st) => {
        if (st?.state === 'downloading') return;
        if (watchId.current != null && watchId.current !== 'native') { stopGpsWatch(); setGpsState('idle'); }
      });
    }, 60000);
    const back = () => { if (document.visibilityState === 'visible' && watchId.current == null) { lastMoveAt.current = Date.now(); startGps(false); } };
    document.addEventListener('visibilitychange', back);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', back); };
  }, []); // eslint-disable-line
  useEffect(() => { startGps(false); return () => stopGpsWatch(); }, []); // eslint-disable-line

  // ----- self-update: when a new version is published, open phones load it by themselves -----
  // (never in the middle of a navigation: it waits until the trip ends)
  const [newVer, setNewVer] = useState(null);
  // v44: the Android app itself (the APK) — which build is installed, and which is the newest
  const [apkNewest, setApkNewest] = useState(LATEST_APK_BUILD);
  useEffect(() => { if (NATIVE) fetch('/apk.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then((a) => { if (a && +a.build > 0) setApkNewest(+a.build); }).catch(() => {}); }, []);
  const [apkMine, setApkMine] = useState(null); // { version, build }
  useEffect(() => {
    if (!NATIVE) return;
    const A = window.Capacitor.isPluginAvailable?.('App') ? nativePlugin('App') : null;
    if (!A?.getInfo) { setApkMine({ version: '?', build: 0 }); return; } // very old app: no way to ask, so it is older than 1.3
    Promise.resolve(A.getInfo()).then((i) => setApkMine({ version: String(i?.version || '?'), build: +i?.build || 0 })).catch(() => setApkMine({ version: '?', build: 0 }));
  }, []);
  // v84: app 1.17+ (build 19): vibrations through Android itself (KnNav.vibrate); a browser keeps navigator.vibrate
  useEffect(() => {
    if (!KnNav || !apkMine || apkMine.build < 19) { setNativeVibrate(null); return; }
    setNativeVibrate((pattern) => { try { Promise.resolve(KnNav.vibrate({ pattern })).catch(() => {}); } catch { /* old app */ } });
    return () => setNativeVibrate(null);
  }, [KnNav, apkMine]);
  // v89 (app 1.18): the «نابینا» mode: two quick presses of volume down = «لە کوێم؟», of volume up = say the next step again
  const volRef = useRef({});
  useEffect(() => {
    if (!KnNav || !apkMine || apkMine.build < 20) return;
    const on = mode === 'blind';
    try { Promise.resolve(KnNav.volumeKeys({ on })).catch(() => {}); } catch { /* old app */ }
    if (!on) return;
    let h = null;
    try {
      h = KnNav.addListener('volumekey', (e) => {
        if (document.visibilityState !== 'visible') return;
        if (e?.key === 'down') volRef.current.where?.(); else if (e?.key === 'up') volRef.current.repeat?.();
      });
    } catch { h = null; }
    return () => { Promise.resolve(h).then((x) => x?.remove?.()).catch(() => {}); try { Promise.resolve(KnNav.volumeKeys({ on: false })).catch(() => {}); } catch { /* ignore */ } };
  }, [KnNav, apkMine, mode]);
  // v67: closing the update bar only hides it for a while; it comes back every 6 hours until the app is updated
  const [apkSnooze, setApkSnooze] = useStored('kw-apk-snooze', 0); // when the bar was last closed
  const APK_REMIND = 6 * 3600e3;
  // v56: a one-time "what's new" card about the offline map
  const [newsSeen, setNewsSeen] = useStored('kw-news-seen', '');
  // v68: a one-time note to everyone: add only what you have seen yourself (wrong items are removed by the admin)
  const [addNoteSeen, setAddNoteSeen] = useStored('kw-note-add', false);
  // v57: apkBehind = the installed app is older than the newest one (whether or not the update bar was closed)
  const apkBehind = !!(NATIVE && apkMine && apkNewest > 0 && apkMine.build < apkNewest);
  const apkOld = apkBehind && Date.now() - apkSnooze > APK_REMIND; // checked again every minute (clockTick)
  // v57: the news card asks for an app update when this app can't keep the map, or is older than the newest
  const newsOldApp = NATIVE && (!offlineSupported || apkBehind);
  // opens the download in Chrome (an http:// link leaves the app; the site sends it on to https)
  const openApkPage = useCallback(() => { location.href = 'http://kurdwaze-barzan.vercel.app/get/Kurd-Nakhsha.apk'; }, []); // v103: starts the download in Chrome at once (vercel.json sends it to the newest release)
  // v102: app 1.23+: the update comes down inside the app, with a bar; older apps download it in Chrome
  const KnUpdate = useMemo(() => (NATIVE && window.Capacitor.isPluginAvailable?.('KnUpdate') ? nativePlugin('KnUpdate') : null), []);
  const appUpdate = useAppUpdate(KnUpdate, openApkPage, () => !!navNow.current);
  const updateNow = useRef(appUpdate); updateNow.current = appUpdate;
  const openApkDownload = () => { setApkSnooze(0); appUpdate.start(); };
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
    // v46: reload only when nobody is using the screen: app in the background, or on the home screen untouched for a minute
    let lastTouch = Date.now();
    const touched = () => { lastTouch = Date.now(); };
    document.addEventListener('pointerdown', touched, true);
    document.addEventListener('keydown', touched, true);
    const go = () => { try { sessionStorage.setItem('kw-updated-to', newVer); } catch { /* blocked */ } location.reload(); };
    const t = setInterval(() => {
      if (updateNow.current.busy()) return; // v105: not while the app's own update comes down or waits for Android's permission page
      if (document.hidden || (sheetRef.current === 'home' && Date.now() - lastTouch > 60000)) go();
    }, 5000);
    return () => { clearInterval(t); document.removeEventListener('pointerdown', touched, true); document.removeEventListener('keydown', touched, true); };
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
  const resultsFor = useRef(''); // v97: the words the results on the page belong to
  useEffect(() => {
    if (sheet !== 'search') return;
    const q = query.trim();
    if (q.length < 2) { resultsFor.current = ''; setResults([]); return; }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        const found = await searchPlaces(q, pos || M.current?.getCenter(), ctrl.signal);
        const qs = skel(q);
        const mine = [places.home && { ...places.home, name: 'ماڵ', address: places.home.name }, places.work && { ...places.work, name: 'کار', address: places.work.name }, ...favs.map((f) => ({ name: f.name, address: f.address || '⭐', pos: f.pos })), ...recents]
          .filter((x) => x && qs && [x.name, x.address].some((t) => skel(t).includes(qs)))
          .map((x, i) => ({ ...x, id: `mine${i}`, mine: true }));
        if (ctrl.signal.aborted) return; // v77: a newer search has started
        resultsFor.current = q;
        setResults([...mine, ...found.filter((f) => !mine.some((m) => haversine(m.pos, f.pos) < 60))]);
      }
      // v97: a search that failed shows no results (the last search's places stayed, and the blind mode read them as the new ones)
      catch (e) { if (e.name !== 'AbortError' && !ctrl.signal.aborted) { resultsFor.current = ''; setResults([]); } if (e.name !== 'AbortError') flash(navigator.onLine === false ? 'ئینتەرنێت نییە — پەیوەندییەکەت بپشکنە' : 'سێرڤەری گەڕان سەرقاڵە، چەند چرکەیەکی تر دووبارە هەوڵ بدەرەوە', 'err'); }
      finally { if (!ctrl.signal.aborted) setSearching(false); }
    }, 450);
    return () => { clearTimeout(t); ctrl.abort(); setSearching(false); }; // v79: the spinner never stays after a cancelled search
  }, [query, sheet]); // eslint-disable-line

  // voice search: record a few seconds, send to /api/stt (Google, Sorani ckb-IQ); fall back to the phone's own recogniser
  const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
  // Sorani voice search needs the Google key on Vercel; without it the microphone would only fail, so it is hidden
  const [sttOn, setSttOn] = useState(false);
  useEffect(() => { fetch('/api/stt').then((r) => (r.ok ? r.json() : {})).then((d) => setSttOn(!!d.on)).catch(() => {}); }, []);
  const recRef = useRef(null);
  const recJob = useRef(null); // v97: the voice search now going on: { stop(), dropped }
  const micOpening = useRef(false);
  const [voiceHeard, setVoiceHeard] = useState(null); // v87: { heard, q, sug: [{ name }] } after a voice search
  const browserVoice = () => {
    if (!SR) { flash('ئەم مۆبایلە گەڕانی دەنگی پشتگیری ناکات', 'err'); return; }
    const rec = new SR();
    rec.lang = 'ckb-IQ'; rec.interimResults = false; rec.maxAlternatives = 1;
    rec.onresult = (e) => { if (recJob.current?.dropped) return; const t = e.results[0][0].transcript; if (voicePick(t)) return; readKey.current = ''; setQuery(t); setSheet('search'); }; // v89: «یەکەم»…
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    setListening(true); setSheet('search');
    const job = { dropped: false, stop: () => { try { rec.abort(); } catch { /* ignore */ } } };
    recJob.current = job;
    try { rec.start(); } catch { setListening(false); }
  };
  const voiceSearch = async () => {
    if (recRef.current) { recRef.current.stop(); return; } // second tap = done talking
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return browserVoice();
    if (micOpening.current) return; // v97: two quick taps opened the microphone twice, and one of them stayed open
    let stream;
    micOpening.current = true;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch { flash('مۆڵەتی مایکرۆفۆن بدە', 'err'); return; }
    finally { micOpening.current = false; }
    const mime = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported?.(m)) || '';
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    let stopWatch = () => {};
    rec.onstop = async () => {
      stopWatch();
      stream.getTracks().forEach((t) => t.stop());
      recRef.current = null;
      if (job.dropped) { setListening(false); return; } // v97: the search page was left while listening: nothing is sent
      if (mode === 'blind') tone(440, 120); // v91: "I stopped listening"
      if (chunks.reduce((n, c) => n + c.size, 0) < 1000) { setListening(false); flash('هیچ دەنگێک نەبیسترا، دووبارە هەوڵ بدەرەوە', 'warn'); return; }
      const blob = new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' });
      setSearching(true);
      try {
        const picking = mode === 'blind' && lastRead.current.list.length && Date.now() - lastRead.current.at < 120000;
        const mineNames = userTerms([...(picking ? PICK_WORDS : []), places.home?.name, places.work?.name, ...favs.map((f) => f.name), ...recents.map((x) => x.name)].filter((x) => x && x !== '…'), 20);
        const r = await fetch(`/api/stt?t=${encodeURIComponent(JSON.stringify(mineNames))}`, { method: 'POST', headers: { 'Content-Type': blob.type || 'audio/webm' }, body: blob });
        if (r.status === 501 || r.status === 404) { setListening(false); setSearching(false); return browserVoice(); } // not set up yet
        const d = await r.json();
        if (job.dropped) { setListening(false); setSearching(false); return; }
        if (d.text && voicePick(d.text)) { setListening(false); setSearching(false); return; } // v89: «یەکەم»…
        if (d.text) {
          // v87: Latin letters ("Ber derdki sere") become Sorani ones, "take me to …" words go, and a name that sounds
          // almost the same as a known one (the person's own places, the towns of the Region) is searched instead
          const heard = d.text.trim();
          let q = cleanHeard(isLatinOnly(heard) ? latinToSorani(heard) : heard);
          let sug = closeNames(q, [...mineNames, ...PLACE_TERMS]);
          if (sug[0] && sug[0].s >= 0.8) { q = sug[0].name; sug = sug.slice(1); }
          const shown = cleanHeard(heard);
          setVoiceHeard({ heard: shown, q, sug: [...(shown !== q && q.length ? [{ name: isLatinOnly(heard) ? cleanHeard(latinToSorani(heard)) : shown }] : []), ...sug].filter((x, i, a) => x.name && x.name !== q && a.findIndex((y) => y.name === x.name) === i).slice(0, 3) });
          readKey.current = ''; // v93: a new voice search is read out even when it finds the same as the last one
          setQuery(q || heard);
        }
        else flash(r.ok ? 'هیچ وشەیەک نەناسرایەوە، دووبارە هەوڵ بدەرەوە'
          : r.status === 429 ? 'زۆر گەڕانی دەنگیت کرد، کەمێکی تر هەوڵ بدەرەوە'
          : r.status === 402 ? 'خولەکەکانی گەڕانی دەنگی ئەم مانگە تەواو بوون'
          : r.status === 401 ? 'کلیلی گەڕانی دەنگی هەڵەیە' : 'کێشە لە ناسینەوەی دەنگ', 'err');
      } catch { flash('کێشەی ئینتەرنێت هەیە', 'err'); }
      setListening(false); setSearching(false);
    };
    recRef.current = rec;
    const job = { dropped: false, stop: () => {
      if (recRef.current !== rec) return;
      if (rec.state === 'recording') { try { rec.stop(); return; } catch { /* below */ } }
      recRef.current = null; setListening(false); stream.getTracks().forEach((t) => t.stop()); // not started yet
    } };
    recJob.current = job;
    setListening(true); setSheet('search'); setQuery('');
    // v91: the blind mode: the app and a screen reader are quiet first, a short tone says "speak now", and the recording
    // stops by itself once the person has spoken and paused (or after 8 s); a second tap still stops it at once
    const blindRec = mode === 'blind';
    if (blindRec) { hushVoice(); tone(880, 140); }
    const begin = () => {
      if (recRef.current !== rec) return;
      try { rec.start(); } catch { recRef.current = null; setListening(false); stream.getTracks().forEach((t) => t.stop()); return; }
      if (blindRec) stopWatch = watchSilence(stream, () => { if (recRef.current === rec && rec.state === 'recording') rec.stop(); });
      setTimeout(() => { if (recRef.current === rec && rec.state === 'recording') rec.stop(); }, blindRec ? 8000 : 6000);
    };
    if (blindRec) setTimeout(begin, 250); else begin();
  };

  // v97: the search page was left while it was listening: the microphone closes and what was heard is thrown away
  useEffect(() => { if (sheet !== 'search' && recJob.current && !recJob.current.dropped) { const j = recJob.current; j.dropped = true; j.stop(); } }, [sheet]);

  // places saved earlier with no name ("…"): look the name up once
  useEffect(() => {
    ['home', 'work'].forEach((k) => {
      const p = places[k];
      if (p && (!p.name || p.name === '…')) reverseGeocode(p.pos).then((info) => setPlaces((ps) => (ps[k] && ps[k].pos === p.pos ? { ...ps, [k]: { ...ps[k], ...info, pos: p.pos } } : ps)));
    });
  }, []); // eslint-disable-line

  const removeRecent = (i) => setRecents((rs) => rs.filter((_, k) => k !== i));

  /* ----- v58: favourite places ----- */
  const favOf = (p) => (p ? favs.find((f) => haversine(f.pos, p.pos) < 30) : null);
  const addFav = (p, emoji = '⭐') => {
    if (!p) return;
    if (favOf(p)) { flash('پێشتر لە دڵخوازەکاندایە'); return; }
    setFavs((fs) => [...fs, { id: `f${Date.now().toString(36)}`, name: p.name && p.name !== '…' ? p.name : 'شوێنی دڵخواز', emoji, pos: p.pos, address: p.address || '' }].slice(-40));
    flash('زیاد کرا بۆ دڵخوازەکان ⭐');
  };
  const removeFav = (id) => setFavs((fs) => fs.filter((f) => f.id !== id));
  const renameFav = (f) => {
    const v = window.prompt('ناوی ئەم شوێنە', f.name);
    if (v == null || !v.trim()) return;
    setFavs((fs) => fs.map((x) => (x.id === f.id ? { ...x, name: v.trim().slice(0, 40) } : x)));
  };
  const nextEmoji = (f) => setFavs((fs) => fs.map((x) => (x.id === f.id ? { ...x, emoji: FAV_EMOJIS[(FAV_EMOJIS.indexOf(x.emoji) + 1) % FAV_EMOJIS.length] } : x)));
  const moveFavUp = (i) => setFavs((fs) => { if (i <= 0) return fs; const a = [...fs]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; return a; });

  /* ----- v58: trips for the dashboard (kept on this phone only) ----- */
  const logTrip = (meters, startedAt) => {
    if (!(meters > 300)) return;
    const now = Date.now();
    setTrips((ts) => [...ts.filter((x) => now - x.t < 60 * 864e5), { t: now, d: Math.round(meters), s: Math.round((now - (startedAt || now)) / 1000) }].slice(-300));
  };

  const openPlace = (p) => {
    if (savingFor === 'fav') { addFav(p); setSavingFor(null); setSheet('favs'); setQuery(''); return; }
    if (savingFor) {
      setPlaces((ps) => ({ ...ps, [savingFor]: p }));
      flash(savingFor === 'home' ? 'ماڵ پاشەکەوت کرا' : 'شوێنی کار پاشەکەوت کرا');
      setSavingFor(null); setSheet('home'); setQuery(''); return;
    }
    setPlace(p); setRouteSets(EMPTY_SETS); setSheet('place'); setQuery('');
    M.current?.flyTo(p.pos, 16);
    if (mode === 'blind') { // v82: the place, how far, and (with the compass) where it is on the clock face
      const face = facingNow();
      const clock = pos && face ? `، لە ${clockWord(clockOf(bearing(pos, p.pos), face.deg))}` : '';
      say([`txt:${p.name && p.name !== '…' ? p.name : 'ئەم شوێنە'}${pos ? `، ${spokenDist(haversine(pos, p.pos))}` : ''}${clock}`], { interrupt: true, force: true, patient: true });
    }
  };

  /* ----- routing ----- */
  const getOrigin = () => pos || M.current?.getCenter() || DEFAULT_CENTER;
  const planId = useRef(0); // v74: only the newest route request may fill the routes screen
  const goWhenReady = useRef(0); // v82: «بە پێ دەست پێ بکە» in the blind mode starts the trip as soon as its route is here
  const planRoute = async (p = place, { go = false } = {}) => {
    if (!p) return;
    if (navNow.current) { if (!window.confirm('ڕێنیشاندانی ئێستا بوەستێت و ئەم شوێنە بکرێتەوە؟')) return; stopNav(); } // v79: a new place during a trip ends the old trip cleanly first
    const myPlan = ++planId.current;
    const fresh = () => planId.current === myPlan;
    goWhenReady.current = go ? myPlan : 0;
    if (!pos) flash('GPS نەدۆزرایەوە — ڕێگا لە ناوەڕاستی نەخشەوە حیساب دەکرێت', 'warn');
    setPlace(p); setRouteIdx(0); setSheet('routes'); setFollow(false);
    setRouteSets({ car: 'loading', foot: 'loading', blind: 'loading' });
    const from = getOrigin();
    setRecents((old) => [{ name: p.name, address: p.address, pos: p.pos }, ...old.filter((x) => haversine(x.pos, p.pos) > 30)].slice(0, 8));
    manualPick.current = false;
    ['car', 'foot'].forEach((m) => {
      fetchRoutes(from, p.pos, m, vehicle)
        .then((rs) => {
          if (!fresh()) return;
          // v82: the blind mode uses the same walking routes (asked once), marked as its own
          setRouteSets((s) => ({ ...s, [m]: rs, ...(m === 'foot' ? { blind: markBlind(rs) } : {}) }));
          if (m === 'car' && vehicle !== 'truck' && navigator.onLine !== false) {
            moreRoutes(rs, from, p.pos).then((more) => { if (more && fresh()) setRouteSets((s) => (s.car === rs ? { ...s, car: more } : s)); });
          }
        })
        .catch(() => { if (fresh()) setRouteSets((s) => ({ ...s, [m]: 'error', ...(m === 'foot' ? { blind: 'error' } : {}) })); });
    });
  };

  /* ----- v82: the «نابینا» (blind) walking mode ----- */
  const chooseMode = (k) => {
    setMode(k);
    if (k === 'blind') { startCompass().catch(() => {}); primeAudio(); flash('دۆخی نابینا چالاک کرا'); say(['txt:دۆخی نابینا چالاک کرا', ...(NATIVE && apkMine?.build >= 20 ? ['vol_help'] : [])], { interrupt: true, force: true }); }
  };
  // v91: the blind mode with a screen reader: the map is skipped, the page language is Arabic when the phone has no
  // Kurdish voice (so TalkBack/VoiceOver read the Kurdish letters with an Arabic voice, not an English one)
  useEffect(() => {
    const blind = mode === 'blind';
    const cv = mapEl.current?.querySelector('canvas');
    if (cv) { if (blind) cv.setAttribute('tabindex', '-1'); else cv.setAttribute('tabindex', '0'); }
    const setLang = () => {
      let v = [];
      try { v = window.speechSynthesis?.getVoices?.() || []; } catch { v = []; }
      const ku = v.some((x) => /^(ckb|ku)/i.test(x.lang));
      document.documentElement.lang = blind && !ku ? 'ar' : 'ckb';
    };
    setLang();
    try { window.speechSynthesis?.addEventListener?.('voiceschanged', setLang); } catch { /* ignore */ }
    return () => { try { window.speechSynthesis?.removeEventListener?.('voiceschanged', setLang); } catch { /* ignore */ } };
  }, [mode]);
  // v83: the vibration test says why when the phone can't vibrate (shown and spoken, as a blind person sees no message)
  const testVibration = () => {
    primeAudio();
    const tell = (t) => { flash(t, 'warn'); say([`txt:${t}`], { interrupt: true, force: true }); };
    if (NATIVE && apkMine && apkMine.build < 19) { tell('بۆ لەرینەوە ئەپی 1.17 دامەزرێنە'); return; }
    if (NATIVE && KnNav && !canVibrate()) { tell('لەرینەوەی ئەپەکە هێشتا ئامادە نییە، ئەپەکە دابخە و بیکەرەوە'); return; }
    if (!NATIVE && isIOS()) { tell('ئایفۆن ڕێگە نادات هیچ ماڵپەڕێک بلەرێتەوە، تەنها دەنگ هەیە'); return; } // v90
    if (!canVibrate()) { tell('ئەم مۆبایلە یان وێبگەڕە لەرینەوە پشتگیری ناکات'); return; }
    const order = [VIB.left, VIB.right, VIB.off, VIB.ok, VIB.arrive];
    resetBuzz(); // v90: the first pulse inside the tap itself
    if (!buzz(order[0])) { tell('مۆبایلەکە ڕێگەی بە لەرینەوە نەدا. لەرینەوە لە ڕێکخستنەکانی مۆبایل داگیرسێنە'); return; }
    order.slice(1).forEach((v) => buzz(v));
    // v90: Chrome (website and installed web app) does not vibrate while the phone is on silent, and says nothing about it
    const help = NATIVE
      ? 'ئەگەر هیچت هەست پێ نەکرد، لەرینەوە لە ڕێکخستنەکانی مۆبایل داگیرسێنە، و دۆخی بێدەنگی تەواو (Do Not Disturb) بکوژێنەوە'
      : 'ئەگەر هیچت هەست پێ نەکرد، مۆبایلەکە لە دۆخی بێدەنگ دەربهێنە و بیخە سەر دەنگ یان لەرینەوە، چونکە Chrome لە دۆخی بێدەنگدا نالەرێتەوە. هەروەها لەرینەوە لە ڕێکخستنەکانی مۆبایل داگیرسێنە. ئەپی ئەندرۆیدی Kurd Nakhsha باشتر دەلەرێتەوە';
    flash(help, 'warn', { quiet: true });
    setTimeout(() => say([`txt:${help}`], { force: true }), 4500); // after the pulses, so the voice does not cover them
  };
  const blindAnnounce = useRef(0); // the person asked to search in the blind mode: the results are read out
  const lastRead = useRef({ at: 0, list: [] }); // v89: the places just read out, to pick one by voice («یەکەم»…)
  // v89: a heard answer that picks one of the places just read out: opens it (returns true), or asks again
  const voicePick = (heard) => {
    const L = lastRead.current;
    if (mode !== 'blind' || !L.list.length || Date.now() - L.at > 120000) return false;
    const i = pickIndex(heard);
    if (i < 0) return false;
    if (!L.list[i]) { say(['pick_again'], { interrupt: true, force: true }); return true; }
    lastRead.current = { at: 0, list: [] };
    openPlace(L.list[i]);
    return true;
  };
  const blindFresh = () => ({ offN: 0, weakSaid: false, offWarned: false, offWarnAt: 0, lastSay: 0, badHead: 0, lastClockAt: 0, stopArm: 0 });
  const blindRef = useRef(blindFresh());
  const posRef = useRef(null); posRef.current = pos;
  const speedRef = useRef(0); speedRef.current = speed;
  const headingRef = useRef(0); headingRef.current = heading;
  const holdSaid = useRef(false); // "hold the phone forward" is said once per opening of the app
  // which way the person faces now: the compass while it reads, else the walking direction while walking
  // walkFirst: while walking, the walking direction (GPS) comes first, as a phone in a pocket points anywhere
  const facingNow = (walkFirst = false) => {
    const walk = speedRef.current >= 2 && Number.isFinite(headingRef.current) ? { deg: headingRef.current, from: 'walk' } : null;
    if (walkFirst && walk) return walk;
    const c = compassNow();
    return c != null ? { deg: c, from: 'compass' } : walk;
  };
  const blindSay = (keys, opts) => { // speaks (when the voice is on) and vibrates (always) the same prompt
    blindRef.current.lastSay = Date.now();
    if (pageQuiet()) return;
    if (!opts?.noVib) buzz(vibFor(keys));
    if (voiceOn || opts?.force) say(keys, opts); // force: a button the person pressed speaks also with the voice off
  };
  // the clock-face direction from here to the route (to the path itself when off it, else 15 m along it)
  const pathClock = (r, at, face) => {
    if (!r || !at || !face) return null;
    const sn = navNow.current?.route === r ? snapOnTrip(at, r.coords, r.cum, navNow.current.hint, navNow.current.along) : snapToLine(at, r.coords, r.cum);
    const target = sn.dist > 12 ? pointAlong(r.coords, r.cum, sn.along + 3).p : pointAlong(r.coords, r.cum, Math.min(r.distance, sn.along + 15)).p;
    if (haversine(at, target) < 2) return null;
    return clockOf(bearing(at, target), face.deg);
  };
  const sayClock = (r, at, face, { hint = false, force = false, noVib = false } = {}) => {
    const n = pathClock(r, at, face);
    if (!n) return false;
    if (hint && face.from === 'compass' && !holdSaid.current) { holdSaid.current = true; blindSay(['hold_phone'], { force }); }
    blindSay([clockKey(n)], { force, noVib });
    blindRef.current.lastClockAt = Date.now();
    return true;
  };
  const blindStart = async (route, withDemo) => {
    blindSay(['b_start']);
    const at = withDemo ? route.coords[0] : posRef.current;
    let face = facingNow();
    if (!face && !withDemo) { const c = await compassSoon(1200); if (c != null) face = { deg: c, from: 'compass' }; }
    if (navNow.current?.route !== route) return;
    if (withDemo && !face) face = { deg: bearing(route.coords[0], pointAlong(route.coords, route.cum, 15).p), from: 'walk' };
    if (!at) blindSay(['wait_gps']); // v88: said, not silent
    else if (!(face && sayClock(route, at, face, { hint: true }))) blindSay(['no_compass']);
    const first = route.steps[1];
    if (!first || first.maneuver?.type === 'arrive') return;
    const t = matchingClip(first.along);
    const key = stepKey(route, first, 1);
    if (t && t <= 100 && first.along > MODES.blind.near * 1.3) {
      blindSay([distKey(t), ...maneuverKeys(first)]);
      spoken.current[key + 'f'] = 1;
    }
  };
  // the big buttons of the blind mode
  const whereBusy = useRef(false);
  const whereAmI = async () => {
    primeAudio();
    const at = navView?.pos || pos;
    if (!at) { say(['gps_lost'], { interrupt: true, force: true }); flash('GPS نەدۆزرایەوە — چاوەڕێ بکە', 'warn'); return; }
    if (whereBusy.current) return;
    whereBusy.current = true;
    startCompass().catch(() => {});
    say(['where_wait'], { interrupt: true, force: true });
    try {
      const [geo, near] = await Promise.all([
        withTimeout(reverseGeocodeFull(at), 8000),
        withTimeout(nearestPlace(at).catch(() => null), 9000),
      ]);
      const parts = [];
      const where = [geo?.road, geo?.area].filter(Boolean);
      parts.push(where.length ? `شوێنی ئێستات: ${where.join('، ')}` : 'ناوی ئەم شەقامە نەزانرا');
      if (near) {
        const face = facingNow();
        const clock = face ? `، لە ${clockWord(clockOf(bearing(at, near.pos), face.deg))}` : '';
        parts.push(`نزیکترین شوێن: ${near.name}، ${spokenDist(haversine(at, near.pos))}${clock}`);
      }
      if (navNow.current && navInfo) {
        const n = navInfo;
        parts.push(n.step.maneuver?.type === 'arrive' ? `${spokenDist(n.remaining)} ماوە بۆ شوێنی مەبەست` : `پاش ${spokenDist(n.toNext)} ${n.step.text}`);
      }
      const text = parts.join('. ');
      setWhereText(text);
      say([`txt:${text}`], { force: true, patient: true });
    } finally { whereBusy.current = false; }
  };
  const [whereText, setWhereText] = useState('');
  useEffect(() => { if (!whereText) return; const t = setTimeout(() => setWhereText(''), 20000); return () => clearTimeout(t); }, [whereText]);
  // "which way?": the clock direction of the path now, from the compass
  const whichWay = async () => {
    primeAudio();
    await startCompass().catch(() => false);
    const r = navNow.current?.route;
    const at = posRef.current;
    if (!r || !at) { flash(!r ? 'سەرەتا شوێنێک هەڵبژێرە و ڕێنیشاندان دەست پێ بکە' : 'چاوەڕێی GPS بە', 'warn'); say([!r ? 'no_trip' : 'wait_gps'], { interrupt: true, force: true }); return; } // v88: also spoken
    let face = facingNow();
    if (!face) { const c = await compassSoon(1200); if (c != null) face = { deg: c, from: 'compass' }; }
    stopVoice();
    if (!(face && sayClock(r, at, face, { hint: true, force: true }))) say(['no_compass'], { force: true });
  };
  // says the next instruction again
  const repeatNext = () => {
    primeAudio();
    if (!navInfo) { say(['no_trip'], { interrupt: true, force: true }); return; } // v88: spoken, not silent
    const st = nav.route.steps[nav.stepIdx];
    stopVoice();
    if (!st) return;
    if (st.maneuver?.type === 'arrive') { say(['b_near'], { force: true }); return; }
    const t = matchingClip(navInfo.toNext);
    // v88: a distance with no recorded clip (e.g. 70 m) is read by the phone's voice, so the distance is never left out
    const dist = navInfo.toNext <= 20 ? [] : t ? [distKey(t)] : [`txt:پاش ${spokenDist(navInfo.toNext)}`];
    blindSay([...dist, ...maneuverKeys(st)], { force: true });
  };
  volRef.current = { where: () => whereAmI(), repeat: () => repeatNext() };
  // stop needs two taps in this mode, so a touch by mistake does not end the trip
  const blindStop = () => {
    const B = blindRef.current;
    if (Date.now() - B.stopArm < 5000) { stopNav(); return; }
    B.stopArm = Date.now();
    say(['stop_confirm'], { interrupt: true, force: true });
    flash('بۆ وەستان دووبارە دەستی لێ بدە', 'warn');
  };

  const startNav = (withDemo = false, given = null) => {
    const route = given || routes[routeIdx]; if (!route) return;
    if (route.blind) { startCompass().catch(() => {}); blindRef.current = blindFresh(); } // v82: from the tap (an iPhone asks for the compass only then)
    spoken.current = {}; alerted.current = {}; passTrack.current = {};
    setNav({ route, along: 0, hint: 0, stepIdx: 1, offCount: 0, offDist: 0, startedAt: Date.now() });
    setFollow(true); setSheet('nav'); setDemo(withDemo);
    if (withDemo) { lastFix.current = null; handleFix(route.coords[0], bearing(route.coords[0], route.coords[Math.min(3, route.coords.length - 1)]), 0); }
    primeAudio();
    setTimeout(() => {
      if (navNow.current?.route !== route) return; // v74: the trip was stopped in the first second: say nothing
      if (route.blind) { blindStart(route, withDemo); return; }
      if (!voiceOn) return;
      say(['start']);
      const first = route.steps[1];
      if (!first) return;
      const toNext = first.along;
      const t = matchingClip(toNext);
      const key = stepKey(route, first, 1); // v67: the same key the trip uses (was a different one, so the first turn was said twice)
      if (t && toNext > cfgOf(route).near * 1.3 && toNext <= (route.mode === 'car' ? 1050 : 350)) {
        say([distKey(t), ...maneuverKeys(first)]);
        spoken.current[key + 'f'] = 1;
        if (t <= 150 && route.mode === 'car') spoken.current[key + 'n'] = 1; // already told, don't repeat right away (v85: car only)
      }
    }, 1400);
  };
  // v82: blind mode: the trip starts by itself once its walking route has come («بە پێ دەست پێ بکە»)
  useEffect(() => {
    if (!goWhenReady.current || goWhenReady.current !== planId.current || nav || sheetRef.current !== 'routes') return;
    const set = routeSets.blind;
    if (set === 'error') { goWhenReady.current = 0; say(['txt:ڕێگا نەدۆزرایەوە، دووبارە هەوڵ بدەرەوە'], { interrupt: true, force: true }); return; }
    if (Array.isArray(set) && set.length) { goWhenReady.current = 0; startNav(false, set[0]); }
  }, [routeSets]); // eslint-disable-line
  // v82: blind mode: what a search found is read out. v92: every time the results of a new search are in, also for a
  // typed search (then only once the person has stopped typing for a moment, not after the first two letters)
  const typedAt = useRef(0);
  const readKey = useRef('');
  useEffect(() => {
    // v93: once the search is left or its words are cleared, the next search is a new one and is read out, also when it
    // finds the same places (saying «ماڵ» every day); within one search the same results are still not repeated
    if (sheet !== 'search' || query.trim().length < 2) { readKey.current = ''; return; }
    if (mode !== 'blind' || searching || listening || resultsFor.current !== query.trim()) return; // v97: never the places of another search
    const key = `${query.trim()}|${results.slice(0, 3).map((x) => x.id).join(',')}|${results.length}`;
    if (key === readKey.current) return;
    const typing = Date.now() - typedAt.current < 4000;
    // v96: the Kurdish voice starts making the sentence now, while the reader waits for the typing to stop
    if (results.length) kvMod.current?.kvWarm(`بۆ ${query.trim()}، ${results.length} ئەنجام دۆزرایەوە. ${results.slice(0, 3).map((x, i) => `${PICK_WORDS[i]}: ${x.name}${pos ? `، ${spokenDist(haversine(pos, x.pos))}` : ''}`).join('. ')}`);
    const t = setTimeout(() => {
      readKey.current = key;
      blindAnnounce.current = 0;
      if (!results.length) { say([`txt:بۆ ${query.trim()} هیچ شوێنێک نەدۆزرایەوە`], { interrupt: true, force: true, patient: true, tag: 'search' }); return; } // v88: says what was searched (a voice search may have heard it wrong)
      const list = results.slice(0, 3);
      const top = list.map((x, i) => `${PICK_WORDS[i]}: ${x.name}${pos ? `، ${spokenDist(haversine(pos, x.pos))}` : ''}`).join('. ');
      lastRead.current = { at: Date.now(), list };
      say([`txt:بۆ ${query.trim()}، ${results.length} ئەنجام دۆزرایەوە. ${top}`, ...(sttOn || SR ? ['pick_hint'] : [])], { interrupt: true, force: true, patient: true, tag: 'search' });
    }, typing ? 1800 : 700);
    return () => clearTimeout(t);
  }, [results, searching, query, listening, sheet]); // eslint-disable-line

  // v96: what the reader says about a search stops at once when its words change or are cleared, the search page is
  // left, a place is picked or a new search starts (guidance is not touched: only speech tagged 'search')
  const searchSaid = useRef('');
  useEffect(() => {
    if (mode !== 'blind') return;
    const now = sheet === 'search' ? `:${query.trim()}` : ''; // v97: leaving the page also counts when nothing is typed (a category being read)
    if (now !== searchSaid.current) { cancelSpeech('search'); kvMod.current?.kvDrop(); searchSaid.current = now; }
  }, [query, sheet, mode]);
  useEffect(() => { if (listening) cancelSpeech('search'); }, [listening]);

  // a location someone sent: open it on the map (asks first if a trip is running)
  const lastIncoming = useRef({ url: '', t: 0 });
  const openIncoming = async (url) => {
    // v74: the same link is dropped only when it comes twice within a few seconds (launch + open events),
    // so it can be opened again later, also after "no" to stopping the trip
    if (!url || (url === lastIncoming.current.url && Date.now() - lastIncoming.current.t < 4000)) return;
    lastIncoming.current = { url, t: Date.now() };
    let r = parseLocation(url);
    if (!r && /^https?:\/\/(maps\.app\.goo\.gl|goo\.gl|g\.co)\//i.test(url)) { // short Google link: ask our server where it leads
      try { const d = await (await fetch(`/api/resolve?u=${encodeURIComponent(url)}`)).json(); r = d.lat != null ? { pos: [d.lat, d.lng], label: '' } : parseLocation(d.url); } catch { /* offline */ }
    }
    if (!r) { flash('ئەم لۆکەیشنە نەناسرایەوە', 'err'); return; }
    if (navNow.current) { if (!window.confirm('ڕێنیشاندان بوەستێت و ئەم شوێنە بکرێتەوە؟')) return; stopNav(); }
    if (r.query) { setQuery(r.query); setSheet('search'); return; }
    const p = r.pos;
    setPlace({ name: r.label || '…', address: '', pos: p }); setRouteSets(EMPTY_SETS); setSheet('place'); setFollow(false);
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
    planId.current++;
    if (nav && !demo) logTrip((nav.done || 0) + nav.along, nav.startedAt);
    setNav(null); setDemo(false); setRouteSets(EMPTY_SETS); setPlace(null); setSheet('home'); setFollow(true);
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
    const r = nav.route; const cfg = cfgOf(r);
    const snap = snapOnTrip(pos, r.coords, r.cum, nav.hint, nav.along);
    const remaining = r.distance - snap.along;
    // v46: a stop on the way was reached
    const nextStop = (r.stops || []).find((st) => !(nav.reached || []).some((q) => haversine(q, st) < 5));
    // v79: a stop off the road (up to 600 m, from «along my route») counts as reached when the car passes its nearest point
    if (nextStop && haversine(pos, nextStop) < 60 + Math.min(600, snapToLine(nextStop, r.coords, r.cum).dist)) {
      setNav((n) => n && { ...n, reached: [...(n.reached || []), nextStop] });
      flash('گەیشتیتە وەستانەکە — دواتر ڕێگاکە بەردەوام دەبێت');
    }
    if (haversine(pos, r.coords[r.coords.length - 1]) < cfg.arrive || remaining < cfg.arrive * 0.7) {
      if (r.blind) blindSay(['b_arrive']); else speakNav(['arrive'], voiceOn);
      if (!demo) logTrip((nav.done || 0) + Math.max(nav.along, snap.along), nav.startedAt);
      setNav(null); setDemo(false); setSheet('arrived'); M.current?.resetView(); return;
    }
    // v82: blind mode: a warning (voice, the way back on the clock face, a strong vibration) already at 14 m off the path
    // after two fixes, and "back on the path" when the person is on it again; the new route still comes at 25 m
    const B = blindRef.current;
    // v88: a rough GPS fix (between tall buildings) can put the person 20–60 m beside the path: in the blind mode
    // such a fix neither warns "off the path" nor counts toward a new route, and the person hears once that the GPS is weak
    const rough = r.blind && !demo && gpsAcc.current != null && gpsAcc.current > Math.max(cfg.warn + 6, 20);
    if (r.blind && !demo) {
      if (rough) {
        if (!B.weakSaid && Date.now() - nav.startedAt > 5000) { B.weakSaid = true; blindSay(['gps_weak']); }
      } else if (gpsAcc.current != null && gpsAcc.current < 15) B.weakSaid = false;
    }
    if (r.blind && !demo && !rough) {
      if (snap.dist > cfg.warn) {
        B.offN++;
        if (B.offN >= 2 && !B.offWarned && Date.now() - B.offWarnAt > 15000) {
          B.offWarned = true; B.offWarnAt = Date.now();
          stopVoice();
          blindSay(['off_path']);
          const face = facingNow(true);
          if (face) sayClock(r, pos, face, { noVib: true }); // the strong "off the path" vibration is enough
        }
      } else {
        B.offN = 0;
        if (B.offWarned && snap.dist < cfg.warn * 0.6) { B.offWarned = false; blindSay(['back_on_path']); }
      }
    }
    if (snap.dist > cfg.offRoute && !demo && !rough) {
      const off = nav.offCount + 1;
      if (off >= 3 && Date.now() - lastReroute.current > 12000) {
        lastReroute.current = Date.now();
        flash('ڕێگای نوێ دەدۆزرێتەوە…', 'warn'); if (r.blind) blindSay(['rerouting']); else speakNav(['rerouting'], voiceOn);
        // v74: the new route only replaces the route it was asked for (a late answer can't land on a newer trip),
        // the km already driven are kept for the trip log, and after a failure it waits a minute before trying again
        fetchRoutes(pos, r.coords[r.coords.length - 1], modeKey(r), r.truck ? 'truck' : vehicle, (r.stops || []).filter((st) => !(nav.reached || []).some((q) => haversine(q, st) < 5)))
          .then((rs) => { rerouteFails.current = 0; if (r.blind) { B.offWarned = false; B.offN = 0; setTimeout(() => { if (navNow.current?.route !== rs[0]) return; const face = facingNow(true); if (face && posRef.current) sayClock(rs[0], posRef.current, face); }, 1800); } setNav((n) => n && n.route === r ? { ...n, route: rs[0], done: (n.done || 0) + n.along, along: 0, hint: 0, stepIdx: 1, offCount: 0, offDist: 0 } : n); })
          .catch(() => { lastReroute.current = Date.now() + 48000; if (!rerouteFails.current++) flash('ڕێگای نوێ نەدۆزرایەوە — ئینتەرنێت بپشکنە', 'err'); });
      }
      setNav((n) => n && { ...n, offCount: off, offDist: snap.dist });
      return;
    }
    let stepIdx = r.steps.findIndex((s, i) => i > 0 && s.along > snap.along + 5);
    if (stepIdx < 0) stepIdx = r.steps.length - 1;
    const next = r.steps[stepIdx];
    const toNext = next.along - snap.along;
    // keyed by the place of the turn (v97: and the side it is reached from), so a re-route never repeats something already said
    const key = stepKey(r, next, stepIdx);
    const isArrive = next.maneuver?.type === 'arrive';
    // "after N metres" is spoken when the real distance reaches N, so the voice and the banner agree
    if (Date.now() - nav.startedAt < 1500) { setNav((n) => n && { ...n, along: Math.max(n.along, snap.along), hint: snap.index, stepIdx, offDist: snap.dist }); return; } // greeting first
    const ladder = usableDist(navLadder(r, speed));
    const tell = (keys) => (r.blind ? blindSay(keys) : speakNav(keys, voiceOn)); // v82: the blind mode also vibrates
    if (isArrive) { // only one calm prompt near the end; "you have arrived" is said on arrival
      if (toNext <= (r.blind ? cfg.nearLead : r.mode === 'car' ? 400 : 80) && !spoken.current[key + 'a']) { spoken.current[key + 'a'] = 1; tell([r.blind ? 'b_near' : 'arrive_soon']); }
    } else if (!spoken.current[key + 'f'] && toNext > cfg.near * 1.6) {
      if (spoken.current[key + 't'] == null) spoken.current[key + 't'] = ladder.find((t) => t <= toNext + 15) || 0;
      const t = spoken.current[key + 't'];
      if (t && toNext <= t + 12) {
        spoken.current[key + 'f'] = 1;
        tell([distKey(t), ...maneuverKeys(next)]);
        if (t <= 150 && r.mode === 'car') spoken.current[key + 'n'] = 1; // v85: on foot (and blind) the turn is said again at the turn itself: 100 m is more than a minute of walking
      }
    }
    if (!isArrive && toNext <= cfg.near && !spoken.current[key + 'n']) {
      spoken.current[key + 'n'] = 1;
      const after = r.steps[stepIdx + 1];
      const chain = after && after.maneuver?.type !== 'arrive' && after.along - next.along < (r.blind ? 40 : 200);
      if (chain) spoken.current[stepKey(r, after, stepIdx + 1) + 'f'] = 1; // "…then turn left" already said: no "after 150 m turn left" right after it
      tell([...maneuverKeys(next), ...(chain ? ['then', ...maneuverKeys(after)] : [])]);
    }
    // v82: blind mode: crossings, "you are on the right path" every 80 m, and the way to turn when walking the wrong way
    if (r.blind && !B.offWarned) {
      const now = Date.now();
      // v89: a pedestrian crossing or traffic lights 15 m ahead (said instead of "a crossing road" at the same spot)
      for (const c of r.crossings || []) {
        if (c.at < snap.along + 3) continue;
        if (c.at - snap.along > 15) break;
        const id = `x:${c.at}`;
        if (!spoken.current[id]) { spoken.current[id] = 1; tell([c.kind === 'signals' ? 'b_signals' : 'b_crossing']); }
      }
      for (const j of r.junctions || []) {
        if (j < snap.along + 3) continue;
        if (j - snap.along > 15) break;
        const id = `j:${j}`;
        if ((r.crossings || []).some((c) => Math.abs(c.at - j) < 15)) { spoken.current[id] = 1; continue; }
        if (!spoken.current[id]) { spoken.current[id] = 1; if (toNext > 10) tell(['junction']); }
      }
      const k = Math.floor(snap.along / cfg.okEvery), a = k * cfg.okEvery;
      if (k >= 1 && !spoken.current[`ok:${k}`] && snap.along - a <= 25 && a < r.distance - 30
        && !r.steps.slice(1).some((st) => Math.abs(st.along - a) < 30) && !(r.junctions || []).some((j) => Math.abs(j - a) < 20) && !(r.crossings || []).some((c) => Math.abs(c.at - a) < 20)) {
        spoken.current[`ok:${k}`] = 1;
        if (now - B.lastSay > 8000) tell(['on_path']);
      }
      // walking direction (GPS) more than 60° away from the path for 3 fixes: say where the path is on the clock face
      const routeDir = bearing(pointAlong(r.coords, r.cum, Math.max(0, snap.along - 5)).p, pointAlong(r.coords, r.cum, snap.along + 10).p);
      const walking = speed >= 2 && !demo;
      if (walking && Math.abs(angleDiff(heading, routeDir)) > 60) B.badHead++; else B.badHead = 0;
      if (B.badHead >= 3 && toNext > 12 && now - B.lastClockAt > 15000 && now - B.lastSay > 5000) {
        B.badHead = 0;
        sayClock(r, pos, { deg: heading, from: 'walk' });
      }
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
    // v74: "at my location" with no GPS yet used to put the report in the middle of the map, for everyone
    if (!at && !navView?.pos && !pos) { flash('GPS نەدۆزرایەوە — چاوەڕێ بکە، یان «لەسەر نەخشە» هەڵبژێرە', 'err'); return; }
    const where = at || navView?.pos || pos;
    const item = { id: Date.now(), type, sub, pos: where, t: Date.now(), up: 0 };
    if (type === 'camera' && limit) item.limit = limit;
    // v46: the same thing is already on the map within 40 m: count it as a "still there" vote instead of a second pin
    const twin = liveReports.find((r) => r.type === type && haversine(r.pos, where) < 40);
    if (twin) {
      if (twin.source === 'cloud' && !alreadyVoted(twin.fid)) voteReport(twin.fid, 'up', PERMANENT.includes(type) ? 0 : (REPORT_TTL[type] || 6) * 3600e3, twin.expiresAt).catch(() => {});
      else if (twin.source !== 'cloud' && !twin.shipped && twin.source !== 'osm') setReports((rs) => rs.map((r) => (r.id === twin.id ? { ...r, up: (r.up || 0) + 1, t: PERMANENT.includes(r.type) ? r.t : Date.now() } : r)));
      alerted.current[twin.id] = 1; alerted.current[`${twin.id}n`] = 1;
      setReportType(null); setSheet(nav ? 'nav' : 'home');
      flash(`${reportById[type].label} پێشتر دانراوە — دەنگەکەت زیاد کرا`);
      return;
    }
    if (cloud.on) {
      const ttlMs = PERMANENT.includes(type) ? 10 * 365 * 864e5 : (REPORT_TTL[type] || 6) * 3600e3;
      addReport({ type, sub, limit: item.limit, pos: where, ttlMs })
        .then((r) => { if (r?.queued) flash(`${reportById[type].label} دانرا — ئینتەرنێت نییە، کاتێک گەڕایەوە بۆ هەمووان دەنێردرێت`, 'warn'); })
        .catch(() => { setReports((rs) => [item, ...rs]); flash('نەنێردرا بۆ هەمووان — تەنها لەسەر ئەم مۆبایلە پاشەکەوت کرا', 'warn'); });
    } else setReports((rs) => [item, ...rs]);
    alerted.current[item.id] = 1; alerted.current[`${item.id}n`] = 1; // don't alarm for the thing you just added
    justAdded.current = { pos: where, t: Date.now() };
    setReportType(null); setSheet(nav ? 'nav' : 'home');
    flash(`${reportById[type].label} دانرا — سوپاس!`);
  };
  // v46: checkpoint waiting time (shared for one hour)
  const submitWait = (at, n) => {
    const sub = WAIT_SUBS[n]; if (!sub) return;
    if (!cloud.on) { flash('ئەمە پێویستی بە ئینتەرنێت هەیە', 'warn'); return; }
    addReport({ type: 'wait', sub, pos: at, ttlMs: REPORT_TTL.wait * 3600e3 })
      .then(() => flash('سوپاس! کاتی وەستان بۆ هەمووان نیشان دەدرێت'))
      .catch(() => flash('نەنێردرا — ئینتەرنێت بپشکنە یان Rules نوێ بکەرەوە', 'err'));
  };
  submitWaitRef.current = submitWait;
  const startPick = () => {
    setSheet('pick'); setFollow(false);
    if (pos) M.current?.flyTo(pos, 17);
  };
  const pickCross = useRef(null);
  const confirmPick = () => {
    const b = pickCross.current?.getBoundingClientRect();
    const at = b && M.current?.pointAt ? M.current.pointAt(b.left + b.width / 2, b.top + b.height / 2) : M.current?.getCenter();
    submitReport(reportType, reportSub, reportLimit, at);
  };

  // ----- proximity alerts: chime + voice for what is AHEAD (with or without a route) -----
  // v45: warn earlier at speed (≈16 s before, 300–700 m), only for things in front of the car,
  // never once they are passed, and drop a queued warning if the car passed before it could play
  const [nearAlert, setNearAlert] = useState(null);
  const passTrack = useRef({}); // id -> { last, min, passed, away }
  const carTrack = useRef([]); // v92: the last fixes { p, h, s }, to know how much the car is turning
  useEffect(() => {
    if (!pos) return;
    const T = carTrack.current, lastT = T[T.length - 1];
    const step = lastT ? haversine(lastT.p, pos) : 0;
    if (!lastT || step > 3) { T.push({ p: pos, s: (lastT?.s || 0) + step }); if (T.length > 60) T.shift(); }
    if (step > 300) T.splice(0, T.length - 1); // a jump (tunnel, GPS back): start again
    const ps = speed >= 8 ? pathState(T) : null; // the car's own path: steadier heading, and how sharp the bend is
    const carH = ps ? ps.h : heading, k = ps ? ps.k : 0;
    const farH = speed >= 8 ? straightHeading(T) : null; // v100: for cameras 200 to 500 m away without a route
    const moving = !!nav || demo || speed >= 8;
    const alertDist = Math.max(ALERT_RADIUS, Math.min(700, (speed / 3.6) * 16));
    const r = nav?.route;
    const snap = r ? snapOnTrip(pos, r.coords, r.cum, nav.hint, nav.along) : null;
    const onRoute = r && snap.dist < 60;
    let closest = null;
    const blindTrip = !!r?.blind;
    for (const rep of liveReports) {
      if (blindTrip && !BLIND_ALERTS.includes(rep.type)) continue; // v82: on foot, only what is in a walker's way
      const d = haversine(pos, rep.pos);
      if (d > 1200) { delete alerted.current[rep.id]; delete alerted.current[rep.id + 's']; delete alerted.current[rep.id + 'n']; delete passTrack.current[rep.id]; continue; }
      const tr = passTrack.current[rep.id] || (passTrack.current[rep.id] = { last: null, min: d, passed: false });
      const last = tr.last;
      tr.last = d;
      if (d < tr.min) tr.min = d;
      // passed: we came close and are now moving away again
      if (!tr.passed && tr.min < 80 && d > tr.min + 30) tr.passed = true;
      // v105: a report we passed stayed quiet until we were 1.2 km away from it, so turning back sooner (or setting off
      // again from a house near a camera) said nothing. Now it counts again as soon as we come back towards it.
      if (tr.passed) {
        tr.away = Math.max(tr.away || 0, d);
        if (d < tr.away - BACK_BY) {
          if (tr.away > BACK_AGAIN) { delete alerted.current[rep.id]; delete alerted.current[rep.id + 's']; delete alerted.current[rep.id + 'n']; }
          tr.passed = false; tr.min = d; tr.away = 0; tr.offs = [];
        }
      }
      if (tr.passed || !moving) continue;
      let again = false;
      let ahead = null;
      if (onRoute) {
        const tol = ROUTE_TOL(rep.type);
        let rs = snapToLine(rep.pos, r.coords, r.cum, snap.index);
        // v105: a road driven there and back passes the camera twice; the second time is farther on along the same line
        if (rs.dist < tol && rs.along < snap.along) { const q = nearBetween(rep.pos, r.coords, r.cum, snap.along + 60, snap.along + 800); if (q && q.dist < tol) { rs = q; again = true; } }
        const a = rs.along - snap.along;
        // v92: a camera or bump 22 m or more from the route is on another road
        if (rs.dist < tol && a > 0) ahead = a;
        else if (rs.dist < tol && a < -15 && d < 200) tr.passed = true; // already behind us on the route
      } else {
        const far = rep.type === 'camera' && d > camCloseDist(speed) && d <= CAM_FAR; // v100
        const sdiff = ((bearing(pos, rep.pos) - (far && farH != null ? farH : ROAD_POINT.has(rep.type) ? carH : heading) + 540) % 360) - 180;
        const diff = Math.abs(sdiff);
        if (diff > 110 && d < 150 && speed >= 15) tr.passed = true; // it is behind the car
        // v92: a camera or bump must be on the road the car is on (see alertgeo.js), over the last few fixes
        else if (far && farH == null) tr.offs = [];
        else if (aheadOnRoad({ d, sdiff, last, kmh: speed, type: rep.type, k: far ? 0 : k }, tr)) ahead = d;
      }
      if (ahead == null || ahead > (rep.type === 'camera' ? CAM_FAR : !onRoute && ROAD_POINT.has(rep.type) ? roadPointDist(speed) : alertDist)) continue;
      if (!closest || ahead < closest.dist) closest = { rep, dist: ahead };
      const stillAhead = () => !passTrack.current[rep.id]?.passed;
      // v100: a camera is said 500 m before it and again 200 m before it (once when it is first noticed closer than 280 m)
      const isCam = rep.type === 'camera', nearSaid = !!alerted.current[rep.id + 'n'];
      const first = !alerted.current[rep.id] && !(isCam && nearSaid);
      if (first || (isCam && !nearSaid && ahead <= CAM_NEAR)) {
        alerted.current[rep.id] = 1;
        if (isCam && ahead <= (first ? CAM_ONCE : CAM_NEAR)) alerted.current[rep.id + 'n'] = 1;
        if (again) { alerted.current[`${rep.id}~1`] = 1; if (alerted.current[rep.id + 'n']) alerted.current[`${rep.id}~1n`] = 1; } // the locked-screen plan's name for the second pass
        if (justAdded.current && Date.now() - justAdded.current.t < 120000 && haversine(justAdded.current.pos, rep.pos) < 30) continue;
        // several bumps in a row: one bell is enough
        if (rep.type === 'bump') { const quiet = Date.now() - lastBumpBell.current < 15000; lastBumpBell.current = Date.now(); if (quiet) continue; }
        const t = reportById[rep.type];
        const w = rep.type === 'checkpoint' ? waitAt(rep.pos) : null;
        flash(`${t.label}${rep.limit ? ` (${rep.limit})` : ''} ${fmtDist(ahead)} لە پێشەوە${w ? ` · وەستان: ${w.sub}` : ''}`, 'warn');
        navigator.vibrate?.([120, 80, 120]);
        if (voiceOn && !pageQuiet()) say([`alert_${rep.type}`], { chime: rep.type === 'camera' ? 'camera' : rep.type === 'bump' ? 'bump' : 'default', valid: stillAhead });
      }
      if (rep.type === 'camera' && rep.limit && speedCfg?.warn !== false && !(nav ? nav.route.blind : mode === 'blind') && speed > rep.limit + 5 && !alerted.current[rep.id + 's']) {
        alerted.current[rep.id + 's'] = 1;
        if (voiceOn && !pageQuiet()) say(['speeding'], { chime: 'camera', valid: stillAhead });
      }
    }
    setNearAlert(closest ? { type: closest.rep.type, dist: closest.dist, limit: closest.rep.limit } : null);
  }, [pos]); // eslint-disable-line

  // ----- v54: hand the trip to the phone itself (KnNav), so the voice keeps going with the screen locked -----
  const speedNow = useRef(0); speedNow.current = speed;
  const reportsNow = useRef([]); reportsNow.current = liveReports;
  const planSent = useRef({ route: '', at: 0 });
  const routeTag = (r) => `${r.blind ? 'b' : ''}${r.id}|${Math.round(r.distance)}|${r.coords.length}`;
  const sendNavPlan = async (fresh) => {
    const n = navNow.current;
    if (!KnNav || !n || !voiceOn || demo) return;
    const r = n.route; const cfg = cfgOf(r);
    const tag = routeTag(r);
    const withRoute = fresh || planSent.current.route !== tag;
    const ladder = usableDist(navLadder(r, speedNow.current));
    const hs = pageQuiet() ? hideSaid.current : null;
    // v105: a new route while the screen is locked: what the phone itself said on the old one is not said again
    if (hs && withRoute) {
      const d = await withTimeout(Promise.resolve(KnNav.spoken()).catch(() => null), 1500);
      if (navNow.current?.route !== r) return;
      markSpoken(d?.ids, hs.s, hs.a);
      markSpoken(d?.ids, spoken.current, alerted.current);
    }
    const reps = r.blind ? reportsNow.current.filter((x) => BLIND_ALERTS.includes(x.type)) : reportsNow.current;
    const { prompts, hazards } = buildNavPlan(r, { cfg, ladder, distKey, maneuverKeys, said: hs ? hs.s : spoken.current, along: n.along || 0, reports: reps, alerted: hs ? hs.a : alerted.current, blind: r.blind ? cfg : null });
    const bellOnly = soundMode === 'chime';
    const bellToo = soundMode === 'both';
    // v82: in the blind mode every prompt also carries its vibration (app 1.16+ vibrates with the screen locked)
    const vib = (p) => (r.blind ? { vib: vibFor(p.keys) || [] } : {});
    const shape = (p) => { if (bellOnly) return { ...p, keys: [], text: '', chime: p.chime || 'default', ...vib(p) }; const v = nativeShape(p.keys); return { ...p, keys: v.keys || [], text: v.text || '', ...(bellToo ? { chime: p.chime || 'default' } : {}), ...vib(p) }; };
    const plan = { route: tag, on: true, mode: r.mode, offRoute: cfg.offRoute, arrive: cfg.arrive, voice: nativeVoice(), along: n.along || 0, prompts: prompts.map(shape), hazards: hazards.map(shape) };
    if (r.blind) {
      Object.assign(plan, { vibOff: VIB.off, vibArrive: VIB.arrive });
      // v89 (app 1.18): a rough fix with the screen locked: no "off the route", and "the GPS is weak" once
      const w = bellOnly ? {} : nativeShape(['gps_weak']);
      Object.assign(plan, { maxAcc: Math.max(cfg.warn + 6, 20), weakKeys: w.keys || [], weakText: w.text || '' });
    }
    // v66: the speed limits of the roads ahead (from the squares already fetched), so the speed warnings also work locked
    if (r.mode === 'car') {
      let limits = [];
      try { limits = routeLimits(r, n.along || 0, limitWaysNear); } catch { /* no limits */ }
      Object.assign(plan, { limits, tol: speedCfg?.tol ?? 5, warn: speedCfg?.warn !== false, announce: speedCfg?.announce !== false, limitSaid: limitSeen.current.said || 0 });
      // the words for "you are too fast" when it is not recorded (Android's own voice says them, as the page does)
      const sp = bellOnly ? {} : nativeShape(['speeding']);
      if (sp.text) plan.speedingText = sp.text;
    }
    if (withRoute) {
      plan.coords = r.coords;
      const keys = bellOnly ? [] : ['arrive', 'rerouting', 'speeding', ...(r.blind ? ['gps_weak', 'b_crossing', 'b_signals', 'junction', 'on_path'] : []), ...LIMIT_CLIPS.map((v) => `limit_${v}`),
        // v105: every distance and every warning, not only the ones of this moment: a trip starts slowly, and on a fast road
        // "after 1 km" was missing on the phone, so "turn left" was said 1 km too early with no distance (the sounds go once per route)
        ...CLIP_DIST.map(distKey), 'then', ...REPORTS.map((x) => `alert_${x.id}`), ...prompts.flatMap((p) => p.keys), ...hazards.flatMap((p) => p.keys)];
      plan.clips = await nativeClips(keys);
      if (navNow.current?.route !== r) return; // the route changed while the clips were read
    }
    try {
      const res = await Promise.resolve(KnNav.plan({ plan: JSON.stringify(plan) }));
      // v74: the trip ended while the phone was reading the plan (arrival): stop it, so the page does not stay quiet
      if (!navNow.current) { navArmed.current = false; Promise.resolve(KnNav.stop()).catch(() => {}); return; }
      navArmed.current = !!res?.armed;
      knLimits.current = !!res?.limits;
      if (withRoute) planSent.current.route = tag;
      planSent.current.at = Date.now();
    } catch { navArmed.current = false; }
  };
  const sendPlanRef = useRef(sendNavPlan); sendPlanRef.current = sendNavPlan;
  // v89: the «نابینا» mode: crossings and traffic lights of the walking route, fetched once for each route
  useEffect(() => {
    const r = nav?.route;
    if (!r?.blind || r.crossings || r.xTried) return;
    r.xTried = true;
    fetchCrossings(r).then((list) => {
      r.crossings = list;
      if (navNow.current?.route === r && KnNav && pageQuiet()) sendPlanRef.current(false); // the phone speaks them too while locked
    }).catch(() => { r.crossings = []; });
  }, [nav?.route]); // eslint-disable-line
  useEffect(() => {
    if (!KnNav) return;
    if (nav && voiceOn && !demo) { sendPlanRef.current(true); return; }
    planSent.current.route = '';
    if (navArmed.current) { navArmed.current = false; Promise.resolve(KnNav.stop()).catch(() => {}); }
  }, [nav?.route, voiceOn, demo, soundMode, voiceOut]); // eslint-disable-line
  useEffect(() => {
    if (!KnNav) return;
    const onVis = () => {
      if (!navNow.current) { // v73: no route: the phone takes over the warnings while hidden
        if (document.visibilityState === 'hidden') { sendWatchRef.current({ hiding: true }); return; }
        if (watchArmed.current) Promise.resolve(KnNav.spoken()).then((d) => { markSpoken(d?.ids, spoken.current, alerted.current); if (d?.freeLimitSaid > 0) limitSeen.current.said = d.freeLimitSaid; }).catch(() => {});
        return;
      }
      // v77: while hidden the page still marks prompts as said (without saying them): the plans sent while hidden use
      // what was said up to the moment of hiding, so the phone does not drop a prompt nobody said
      if (document.visibilityState === 'hidden') { hideSaid.current = { s: { ...spoken.current }, a: { ...alerted.current } }; sendPlanRef.current(false); return; }
      hideSaid.current = null;
      // back on screen: mark what the phone said meanwhile, so the page does not say it again
      Promise.resolve(KnNav.spoken()).then((d) => { markSpoken(d?.ids, spoken.current, alerted.current); if (d?.limitSaid > 0) limitSeen.current.said = d.limitSaid; }).catch(() => {});
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      if (navArmed.current) { navArmed.current = false; Promise.resolve(KnNav.stop()).catch(() => {}); }
      if (watchArmed.current) { watchArmed.current = false; try { Promise.resolve(KnNav.watch({ plan: '{"on":false}' })).catch(() => {}); } catch { /* old app */ } }
    };
  }, [KnNav]); // eslint-disable-line
  // keep the phone's list up to date while the page speaks, so a prompt just said is not said again on locking
  useEffect(() => {
    if (!KnNav || !nav || demo || document.visibilityState !== 'visible' || Date.now() - planSent.current.at < 10000) return;
    sendPlanRef.current(false);
  }, [pos]); // eslint-disable-line
  // a new camera or bump reported during the trip while the screen is off: give it to the phone too
  useEffect(() => {
    if (!KnNav || !nav || !pageQuiet() || Date.now() - planSent.current.at < 15000) return;
    sendPlanRef.current(false);
  }, [liveReports]); // eslint-disable-line

  // ----- v73: without a route, the phone itself warns for the reports around the car while the screen is locked -----
  // Before, only the page spoke without a route, and Android stops the page soon after locking: one warning, then
  // silence. Now the page hands the phone (KnNav.watch, app 1.12+) every report within 30 km (cameras, bumps,
  // checkpoints, police, crashes… the user's own ones too), their sounds and the speed-limit roads it has fetched.
  // The phone keeps them and uses its own GPS while the app is hidden; the page stays quiet then.
  const watchSent = useRef({ at: 0, center: null, sig: '', clipSig: '', waysTick: -1, no: false, fails: 0 });
  const posNow = useRef(null); posNow.current = pos;
  const limitTickNow = useRef(0);
  const sendWatch = async ({ off = false, hiding = false } = {}) => {
    const W = watchSent.current;
    if (!KnNav || W.no) return;
    const want = !off && voiceOn && !demo && !navNow.current;
    if (!want) {
      W.sig = '';
      if (watchArmed.current) { watchArmed.current = false; try { await Promise.resolve(KnNav.watch({ plan: '{"on":false}' })); } catch { /* ignore */ } }
      return;
    }
    const center = posNow.current || lastFix.current;
    if (!center) return;
    if (W.busy) { W.again = true; W.againHiding = W.againHiding || hiding; return; } // v79: a retry keeps «hiding»
    W.busy = true;
    try {
      await loadVoice(); // which sounds are recorded decides between the clips and Android's own voice
      const bellOnly = soundMode === 'chime';
      const plan = { on: true, voice: nativeVoice(), tol: speedCfg?.tol ?? 5, warn: speedCfg?.warn !== false && mode !== 'blind', announce: speedCfg?.announce !== false && mode !== 'blind', limitSaid: limitSeen.current.said || 0 };
      const sp = bellOnly ? {} : nativeShape(['speeding']);
      plan.speedingText = sp.text || '';
      // the reports, nearest first
      const near = [];
      for (const r of reportsNow.current) { if (!r?.pos) continue; const d = haversine(center, r.pos); if (d < 30000) near.push([d, r]); }
      near.sort((a, b) => a[0] - b[0]);
      const list = near.slice(0, 3000).map(([, r]) => r);
      const sig = `${soundMode}|${voiceStats().ready}|${list.map((r) => `${r.id}:${r.limit || 0}`).join(',')}`;
      const ids = new Set(list.map((r) => String(r.id)));
      if (sig !== W.sig || !W.center || haversine(W.center, center) > 10000) {
        plan.points = list.map((r) => {
          const chime = r.type === 'camera' ? 'camera' : r.type === 'bump' ? 'bump' : 'default';
          const v = bellOnly ? {} : nativeShape([`alert_${r.type}`]);
          return { id: String(r.id), lat: +r.pos[0].toFixed(6), lng: +r.pos[1].toFixed(6), keys: v.keys || [], text: v.text || '', chime,
            ...(r.type === 'camera' && r.limit > 0 ? { limit: r.limit } : {}), ...(r.type === 'bump' ? { bump: true } : {}) };
        });
      }
      // what the page already warned about (and the report just added), so it is not said again.
      // Only while the page itself speaks (on screen, or just now going off it): while hidden it marks what it
      // would have said without saying it, and the phone must still say those.
      const said = [];
      if (hiding || document.visibilityState === 'visible') {
      for (const k of Object.keys(alerted.current)) {
        if (ids.has(k)) said.push(k);
        else if (k.endsWith('s') && ids.has(k.slice(0, -1))) said.push(`${k.slice(0, -1)}#s`);
        else if (k.endsWith('n') && ids.has(k.slice(0, -1))) said.push(`${k.slice(0, -1)}#n`);
      }
      const ja = justAdded.current;
      if (ja && Date.now() - ja.t < 120000) for (const r of list) if (haversine(ja.pos, r.pos) < 30) { said.push(String(r.id)); if (r.type === 'camera') said.push(`${r.id}#n`); } // v105: both warnings of a camera
      }
      plan.said = said;
      if (hiding) plan.fresh = true; // v105 (app 1.24): this list replaces what the phone remembered from the last time it was locked
      // the sounds, once (again when the recorded voices or the sound mode change)
      const vs = voiceStats();
      const clipSig = `${soundMode}|${vs.ready}|${vs.total}`;
      if (clipSig !== W.clipSig) {
        const keys = bellOnly ? [] : ['speeding', ...LIMIT_CLIPS.map((v) => `limit_${v}`), ...REPORTS.map((r) => `alert_${r.id}`)];
        plan.clips = await nativeClips(keys);
      }
      // the roads with a known speed limit around here (the squares the page has fetched)
      if (limitTickNow.current !== W.waysTick) {
        const ways = [];
        for (const list2 of limitCache.current.values()) for (const w of list2 || []) {
          if (!w?.coords?.length) continue;
          const flat = [];
          for (const c of w.coords) flat.push(+c[0].toFixed(5), +c[1].toFixed(5));
          ways.push([flat, w.fwd || 0, w.bwd || 0, w.limit || 0]);
        }
        plan.ways = ways;
      }
      const res = await Promise.resolve(KnNav.watch({ plan: JSON.stringify(plan) }));
      watchArmed.current = !!res?.armed && !navNow.current;
      knFree.current = !!res?.limits;
      if (plan.points) { W.sig = sig; W.center = center; }
      if (plan.clips) W.clipSig = clipSig;
      if (plan.ways) W.waysTick = limitTickNow.current;
      W.at = Date.now();
      W.fails = 0; // v77: only failures in a row turn it off
    } catch (e) {
      // app 1.11 or older: no watch() yet, the page keeps speaking as before (any other failure: tried again later)
      watchArmed.current = false;
      if (typeof KnNav.watch !== 'function' || /implement/i.test(String(e?.code || '') + String(e?.message || e || '')) || ++W.fails >= 5) W.no = true;
    } finally {
      W.busy = false;
      if (W.again) { const h = !!W.againHiding; W.again = false; W.againHiding = false; setTimeout(() => sendWatchRef.current({ hiding: h }), 500); }
    }
  };
  const sendWatchRef = useRef(sendWatch); sendWatchRef.current = sendWatch;
  // start (and stop during a trip: the route plan above warns then)
  useEffect(() => {
    if (!KnNav) return;
    const t = setTimeout(() => sendWatchRef.current(), 1500);
    return () => clearTimeout(t);
  }, [KnNav, !!nav, voiceOn, demo, soundMode, voiceOut, speedCfg, mode === 'blind']); // eslint-disable-line
  // the car went far (more than 10 km from the last list): a new list around it
  useEffect(() => {
    if (!KnNav || nav || !pos) return;
    const W = watchSent.current;
    if (W.center ? haversine(W.center, pos) > 10000 : !W.busy && Date.now() - W.at > 5000) { W.at = Date.now(); sendWatchRef.current(); }
  }, [pos]); // eslint-disable-line

  // unlock sound on the first tap anywhere (phones block audio until then)
  useEffect(() => {
    const unlock = () => primeAudio();
    document.addEventListener('pointerdown', unlock, { once: true });
    return () => document.removeEventListener('pointerdown', unlock);
  }, []);

  // ----- speed limit of the road I'm on -----
  // v58: squares of about 2 km are kept (not only the one I'm in), the square ahead on the route is fetched
  // early, and on a road with a different limit for each direction the one for my direction is used
  const limitCache = useRef(new Map()); // cell -> ways
  // v66: the roads with a known limit around a point (the 9 squares around it that are already fetched)
  const limitWaysNear = (p) => {
    const [ci, cj] = limitCell(p).split(',').map(Number);
    const out = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const w of limitCache.current.get(`${ci + a},${cj + b}`) || []) out.push(w);
    return out;
  };
  const limitTried = useRef(new Map()); // cell -> time of the last try
  const [limitTick, setLimitTick] = useState(0);
  limitTickNow.current = limitTick;
  // v73: new or removed reports, new speed-limit roads: hand them to the phone (a little later, so many changes go together)
  useEffect(() => {
    if (!KnNav || nav) return;
    const hidden = document.visibilityState === 'hidden';
    const wait = hidden ? 1000 : Math.max(3000, 30000 - (Date.now() - watchSent.current.at));
    const t = setTimeout(() => sendWatchRef.current(), wait);
    return () => clearTimeout(t);
  }, [liveReports, limitTick]); // eslint-disable-line
  // v66: new speed limits fetched while the screen is off during a trip: give them to the phone too
  useEffect(() => {
    if (!KnNav || !nav || !limitTick || !pageQuiet() || Date.now() - planSent.current.at < 15000) return;
    sendPlanRef.current(false);
  }, [limitTick]); // eslint-disable-line
  const limitBusy = useRef(0);
  useEffect(() => {
    if (!pos || !(nav || speed >= 5)) return;
    if (Date.now() - limitBusy.current < 8000) return;
    const want = [pos];
    if (nav?.route) want.push(pointAlong(nav.route.coords, nav.route.cum, (nav.along || 0) + 1500).p);
    const p = want.find((q) => { const c = limitCell(q); return !limitCache.current.has(c) && Date.now() - (limitTried.current.get(c) || 0) > 120000; });
    if (!p) return;
    const cell = limitCell(p);
    limitBusy.current = Date.now(); limitTried.current.set(cell, Date.now());
    fetchRoadLimits(p).then((ways) => {
      const cache = limitCache.current; cache.set(cell, ways);
      while (cache.size > 16) cache.delete(cache.keys().next().value);
      setLimitTick((t) => t + 1);
    }).catch(() => {});
  }, [pos]); // eslint-disable-line
  // v97: the «نابینا» mode is for walking: in a car or bus in that mode nothing is said about speed (as v82 meant)
  const noSpeedTalk = nav ? !!nav.route.blind : mode === 'blind';
  const roadLimit = useMemo(() => {
    if (!pos) return null;
    const [ci, cj] = limitCell(pos).split(',').map(Number);
    let best = null;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      for (const w of limitCache.current.get(`${ci + a},${cj + b}`) || []) {
        const sn = snapToLine(pos, w.coords, w.cum);
        if (sn.dist > 22) continue;
        const i = Math.min(sn.index, w.coords.length - 2);
        const segB = w.coords.length > 1 ? bearing(w.coords[i], w.coords[i + 1]) : heading;
        const diff = Math.abs(angleDiff(heading || 0, segB));
        const parallel = diff < 35 || diff > 145;
        const score = sn.dist + (parallel || speed < 8 ? 0 : 15); // a crossing road is less likely than the one I drive on
        const limit = speed >= 8 ? (diff < 90 ? w.fwd : w.bwd) || w.limit : w.limit;
        if (!best || score < best.score) best = { score, limit };
      }
    }
    return best?.limit || null;
  }, [pos, limitTick]); // eslint-disable-line
  const tol = speedCfg?.tol ?? 5;
  const overCount = useRef(0);
  const lastSpeedWarn = useRef(0);
  useEffect(() => {
    if (!roadLimit || !speed || noSpeedTalk) { overCount.current = 0; return; }
    if (speed > roadLimit + tol) overCount.current++; else overCount.current = 0;
    if (overCount.current >= 3 && speedCfg?.warn !== false && Date.now() - lastSpeedWarn.current > 45000) {
      lastSpeedWarn.current = Date.now();
      navigator.vibrate?.([200, 100, 200]);
      // v66: while locked an app that says the limits itself (1.10+) does it; an older app leaves it to the page
      if (voiceOn && speedCfg?.warn !== false && !nativeLimits()) say(['speeding'], { chime: 'default' });
    }
    // v66: counted on every GPS fix (it was only when the speed number changed, so at a steady speed the warning never came)
  }, [pos, roadLimit]); // eslint-disable-line
  // v58: a new speed limit is said once in Sorani ("سنووری خێرایی ٦٠") when it has been seen twice in a row
  const limitSeen = useRef({ v: null, n: 0, said: null, at: 0 });
  useEffect(() => {
    const driving = nav ? nav.route.mode === 'car' && !demo : speed >= 20 && mode !== 'blind';
    const L = limitSeen.current;
    if (!driving) { L.v = null; L.n = 0; if (!nav && speed < 5) L.said = null; return; }
    if (!roadLimit) return;
    if (roadLimit === L.v) L.n++; else { L.v = roadLimit; L.n = 1; }
    if (L.n < 2 || L.said === roadLimit || Date.now() - L.at < 15000) return; // v77: < 2, a limit held back by the 15 s gate is said later
    L.said = roadLimit; L.at = Date.now();
    setLimitPulse(Date.now());
    if (!voiceOn || speedCfg?.announce === false || nativeLimits()) return;
    const k = `limit_${roadLimit}`;
    if (LIMIT_CLIPS.includes(roadLimit) && hasClip(k)) say([k]);
    else say([], { chime: 'default' }); // not recorded yet (v77: through the same way as the voice, e.g. as a call to the car): a short bell, and the sign on the screen flashes
  }, [roadLimit, pos]); // eslint-disable-line
  const shownLimit = nearAlert?.limit || roadLimit;

  // ----- nearby categories -----
  const [catBusy, setCatBusy] = useState(null);
  const catAsk = useRef(0);
  const queryRef = useRef(''); queryRef.current = query;
  const searchCategory = async (cat) => {
    const at = pos || M.current?.getCenter() || DEFAULT_CENTER;
    const my = ++catAsk.current;
    // v97: a newer category, or words typed meanwhile, win over a late answer
    const mine = () => my === catAsk.current && queryRef.current.trim().length < 2;
    if (mode === 'blind') cancelSpeech('search');
    setCatBusy(cat.id); setQuery(''); queryRef.current = '';
    try {
      const items = await fetchNearby(cat, at);
      if (!mine()) { if (my === catAsk.current) setCatBusy(null); return; }
      resultsFor.current = '';
      setResults(items);
      // v97: the blind mode also reads these places out (only words typed or spoken were read), and one of them can be
      // picked by voice in the same way
      if (items.length && modeRef.current === 'blind' && sheetRef.current === 'search') {
        const list = items.slice(0, 3), here = posNow.current;
        lastRead.current = { at: Date.now(), list };
        say([`txt:${cat.label}، ${items.length} ئەنجام دۆزرایەوە. ${list.map((x, i) => `${PICK_WORDS[i]}: ${x.name}${here ? `، ${spokenDist(haversine(here, x.pos))}` : ''}`).join('. ')}`, ...(sttOn || SR ? ['pick_hint'] : [])], { interrupt: true, force: true, patient: true, tag: 'search' });
      }
      if (!items.length) flash(`لە نزیکەوە هیچ «${cat.label}» نەدۆزرایەوە`, 'warn');
    } catch { if (mine()) flash(navigator.onLine === false ? 'ئینتەرنێت نییە — پەیوەندییەکەت بپشکنە' : 'سێرڤەری نەخشە سەرقاڵە، دووبارە هەوڵ بدەرەوە', 'err'); }
    if (my === catAsk.current) setCatBusy(null);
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
    // v46: which lanes to take, when the map data has them and the turn is close
    const lanesRaw = shown === step && toNext < 800 ? step.intersections?.[0]?.lanes : null;
    const lanes = Array.isArray(lanesRaw) && lanesRaw.length >= 2 && lanesRaw.some((l) => l.valid) && lanesRaw.some((l) => !l.valid) ? lanesRaw : null;
    return { lanes, step: shown, toNext, remaining, remainingSec, eta: new Date(Date.now() + remainingSec * 1000), then: shown === step && then && then.maneuver?.type !== 'arrive' && then.along - step.along < 250 ? then : null };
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

  /* ----- v46: SOS — send my place to someone right away ----- */
  const shareSos = () => {
    const here = navView?.pos || pos;
    if (!here) { flash('GPS نەدۆزرایەوە — چەند چرکەیەک چاوەڕێ بکە', 'warn'); startGps(true); return; }
    const text = `🆘 پێویستم بە یارمەتییە. ئەمە شوێنی ئێستامە:\n${placeLink(here, 'شوێنی ئێستام')}\nhttps://maps.google.com/?q=${here[0].toFixed(6)},${here[1].toFixed(6)}`;
    if (navigator.share) navigator.share({ text }).catch(() => {});
    else { navigator.clipboard?.writeText(text); flash('کۆپی کرا — بینێرە بۆ کەسێک'); }
  };

  /* ----- v46: live trip link — friends see the car move until it arrives ----- */
  const [trip, setTrip] = useState(null); // { id, until }
  const tripInfo = () => ({ pos: navView?.pos || pos, dest: place?.name || '', eta: navInfo ? navInfo.eta.getTime() : 0, left: navInfo ? navInfo.remaining : 0, until: trip?.until || 0 });
  const startLiveTrip = async () => {
    if (!cloud.on) { flash('ئەمە پێویستی بە ئینتەرنێت هەیە', 'warn'); return; }
    if (!navInfo || !(navView?.pos || pos)) return;
    try {
      const until = Date.now() + Math.min(6 * 3600e3 - 10 * 60e3, navInfo.remainingSec * 1500 + 30 * 60e3); // v67: kept under Firebase's 6 h limit (a phone clock a second fast was refused)
      const id = await startTrip({ ...tripInfo(), until });
      setTrip({ id, until });
      const text = `گەشتەکەم بە زیندوویی ببینە، تا ${fmtClock(navInfo.eta)} دەگەمە ${place?.name || 'شوێنی مەبەست'}:\n${SITE}/?trip=${id}`;
      if (navigator.share) navigator.share({ text }).catch(() => {});
      else { navigator.clipboard?.writeText(text); flash('بەستەرەکە کۆپی کرا — بینێرە بۆ هاوڕێکەت'); }
    } catch { flash('نەکرا — Rulesـی Firebase نوێ بکەرەوە (trips)', 'err'); }
  };
  const tripRef = useRef(null); tripRef.current = { trip, info: tripInfo };
  useEffect(() => {
    if (!trip) return;
    const t = setInterval(() => {
      const { trip: tr, info } = tripRef.current;
      if (!tr || Date.now() > tr.until) { setTrip(null); return; }
      const x = info(); if (x.pos) updateTrip(tr.id, x).catch(() => {});
    }, 20000);
    return () => clearInterval(t);
  }, [trip]);
  useEffect(() => { // the trip ended: tell the watchers, once
    if (nav || !trip) return;
    const x = tripRef.current.info();
    if (x.pos) updateTrip(trip.id, { ...x, done: true, until: trip.until }).catch(() => {});
    setTrip(null);
  }, [nav]); // eslint-disable-line
  // watching a friend's trip: the site was opened with ?trip=…
  const [friend, setFriend] = useState(null);
  useEffect(() => {
    const id = /[?&]trip=([A-Za-z0-9]{16,24})/.exec(location.search)?.[1];
    if (!id) return;
    let stop = () => {}, first = true;
    initShared().then((ok) => {
      if (!ok) return;
      stop = watchTrip(id, (d) => {
        if (!d || !Number.isFinite(+d.lat) || !Number.isFinite(+d.lng)) { setFriend({ missing: true }); return; }
        const p = [+d.lat, +d.lng];
        setFriend({ pos: p, dest: String(d.dest || '').slice(0, 60), eta: +d.eta || 0, left: +d.left || 0, at: +d.at || 0, done: !!d.done });
        M.current?.setFriend(p);
        if (first) { first = false; setFollow(false); M.current?.flyTo(p, 14); }
      });
    });
    return () => { stop(); M.current?.setFriend(null); };
  }, []); // eslint-disable-line

  /* ----- v46: search along the route and add a stop ----- */
  const [along, setAlong] = useState({ cat: null, list: null });
  const searchAlong = async (cat) => {
    if (!nav) return;
    setAlong({ cat, list: 'loading' });
    try { setAlong({ cat, list: await fetchAlongRoute(cat, nav.route.coords, nav.route.cum, nav.along) }); }
    catch { setAlong({ cat, list: 'error' }); }
  };
  const addStop = (x) => {
    if (!nav) return;
    const r = nav.route;
    const dest = r.coords[r.coords.length - 1];
    const left = (r.stops || []).filter((st) => !(nav.reached || []).some((q) => haversine(q, st) < 5));
    if (!navView?.pos && !pos) { flash('GPS نەدۆزرایەوە — چاوەڕێ بکە و دووبارە هەوڵ بدەرەوە', 'err'); return; } // v74: was worked out from the start of the route
    flash('ڕێگا لە ڕێی ئەو شوێنەوە دەدۆزرێتەوە…');
    fetchRoutes(navView?.pos || pos || r.coords[0], dest, modeKey(r), r.truck ? 'truck' : vehicle, [...left, x.pos].sort((a, b) => snapToLine(a, r.coords, r.cum).along - snapToLine(b, r.coords, r.cum).along))
      .then((rs) => { setNav((n) => n && n.route === r ? { ...n, route: rs[0], done: (n.done || 0) + n.along, along: 0, hint: 0, stepIdx: 1, offCount: 0, offDist: 0 } : n); setSheet('nav'); setAlong({ cat: null, list: null }); flash(`${x.name} زیاد کرا وەک وەستان ✓`); })
      .catch(() => flash('ڕێگا نەدۆزرایەوە — دووبارە هەوڵ بدەرەوە', 'err'));
  };

  /* ----- v46: keep the map of a route on the phone, for places without internet ----- */
  const [offline, setOffline] = useState(null); // { done, total, failed, finished }
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const on = (e) => { if (e.data?.type === 'prefetch-progress') setOffline(e.data); };
    navigator.serviceWorker.addEventListener('message', on);
    return () => navigator.serviceWorker.removeEventListener('message', on);
  }, []);
  /* v50: the route itself is kept too, so it can be opened later without internet */
  const [savedRoutes, setSavedRoutes] = useStored('kw-saved-routes', []);
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  useEffect(() => {
    const up = () => setOnline(true), down = () => setOnline(false);
    window.addEventListener('online', up); window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);
  // v57: a route from the server carries each turn's own copy of the line and every crossing on the way.
  // Only what the trip uses is kept (the long line once, the turns, the lanes), so six long routes still fit
  // in the phone's storage. The distances along the line are worked out again when a route is opened.
  const slimRoute = (route) => {
    const { cum, ...rest } = route; // eslint-disable-line no-unused-vars
    return { ...rest, steps: (route.steps || []).map(({ geometry, intersections, ...st }) => { // eslint-disable-line no-unused-vars
      const lanes = intersections?.[0]?.lanes;
      return Array.isArray(lanes) && lanes.length ? { ...st, intersections: [{ lanes }] } : st;
    }) };
  };
  const keepRoute = (route) => {
    const dest = route.coords[route.coords.length - 1];
    const name = place?.name && place.name !== '…' ? place.name : 'شوێنی مەبەست';
    const item = { id: Date.now(), name, dest, at: Date.now(), route: slimRoute(route) };
    let list = [item, ...(savedRoutes || []).filter((x) => !(x.name === name && haversine(x.dest, dest) < 50))].slice(0, 6);
    // the phone's storage is full: drop the oldest saved routes until the new one fits
    for (;;) {
      try { localStorage.setItem('kw-saved-routes', JSON.stringify(list)); break; } catch {
        if (list.length > 1) list = list.slice(0, -1);
        else { flash('شوێن نییە بۆ پاشەکەوتکردنی ئەم ڕێگایە لەسەر مۆبایلەکە', 'warn'); return false; }
      }
    }
    setSavedRoutes(list);
    return true;
  };
  const openSaved = (x) => {
    if (navNow.current) { if (!window.confirm('ڕێنیشاندانی ئێستا بوەستێت و ئەم شوێنە بکرێتەوە؟')) return; stopNav(); } // v79: a new place during a trip ends the old trip cleanly first
    setPlace({ name: x.name, address: '', pos: x.dest });
    startNav(false, x.route.cum ? x.route : { ...x.route, cum: cumulative(x.route.coords) });
  };
  const removeSaved = (id) => setSavedRoutes((list) => (list || []).filter((x) => x.id !== id));
  const saveRouteMap = async (route) => {
    if (!route) return;
    if (!keepRoute(route)) return;
    // v52: the whole of Iraq is already on the phone (Android app): only the route itself needs keeping
    if (offlineReady()) { flash('ڕێگاکە پاشەکەوت کرا ✓ — نەخشەی هەموو عێراق لەسەر مۆبایلەکەتە'); return; }
    const sw = (await navigator.serviceWorker?.ready.catch(() => null))?.active;
    if (!sw) { flash('ئەم مۆبایلە ڕێگە نادات — لە Chrome ی نوێ بیکەرەوە', 'warn'); return; }
    const urls = M.current?.routeTileUrls(route.coords) || [];
    if (!urls.length) { flash('نەخشەکە هێشتا بار نەبووە — دووبارە هەوڵ بدەرەوە', 'warn'); return; }
    setOffline({ done: 0, total: urls.length, failed: 0 });
    sw.postMessage({ type: 'prefetch-tiles', urls });
    flash('نەخشەی ئەم ڕێگایە پاشەکەوت دەکرێت…');
  };

  /* ----- v46: weather along the route (Open-Meteo, free, no key) ----- */
  const [weather, setWeather] = useState(null);
  const weatherFor = useRef('');
  checkWeatherRef.current = (route) => checkWeather(route);
  const checkWeather = useCallback((route) => {
    if (!route) return;
    const key = `${route.distance}-${route.coords[0]}`;
    if (weatherFor.current === key) return;
    weatherFor.current = key; setWeather(null);
    const pts = [0, 0.25, 0.5, 0.75, 1].map((f) => pointAlong(route.coords, route.cum, route.distance * f).p);
    const q = `latitude=${pts.map((p) => p[0].toFixed(2)).join(',')}&longitude=${pts.map((p) => p[1].toFixed(2)).join(',')}&current=weather_code,visibility,wind_speed_10m`;
    fetch(`https://api.open-meteo.com/v1/forecast?${q}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (weatherFor.current !== key || !d) return;
      const list = Array.isArray(d) ? d : [d];
      const worst = { code: 0, vis: 99999, wind: 0 };
      list.forEach((x) => { const c = x.current || {}; worst.code = Math.max(worst.code, +c.weather_code || 0); worst.vis = Math.min(worst.vis, Number.isFinite(+c.visibility) ? +c.visibility : 99999); worst.wind = Math.max(worst.wind, +c.wind_speed_10m || 0); });
      const notes = [];
      if (worst.code >= 95) notes.push('⛈ هەورەتریشقە');
      else if (worst.code >= 71 && worst.code <= 86 && !(worst.code >= 80 && worst.code <= 82)) notes.push('❄️ بەفر');
      else if (worst.code >= 51) notes.push('🌧 باران');
      if (worst.code === 45 || worst.code === 48 || worst.vis < 1000) notes.push('🌫 تەم — بینین کەمە');
      if (worst.wind >= 50) notes.push('💨 بای بەهێز');
      setWeather(notes.length ? notes.join(' · ') : '');
    }).catch(() => {});
  }, []);

  const recenter = () => {
    setFollow(true);
    if (!pos) { startGps(true); return; }
    if (nav && navView) M.current?.followNav(navView.pos, navView.heading, speed, nav.route.mode);
    else M.current?.followFree(pos, 16, panelH);
  };

  // v74: during a trip there is no "home" screen: going back from favourites, saved routes, search or a place
  // used to show the home bar, which has no stop button and no arrival time. Now it returns to the trip screen.
  useEffect(() => { if (nav && sheet === 'home') setSheet('nav'); }, [!!nav, sheet]); // eslint-disable-line

  /* ----- phone "back" gesture / button: go back inside the app instead of closing it ----- */
  const goBack = () => {
    switch (sheet) {
      case 'search': setSheet(savingFor === 'fav' ? 'favs' : 'home'); setSavingFor(null); setQuery(''); return true;
      case 'along': setSheet('nav'); return true;
      case 'place': setPlace(null); setSheet('home'); return true;
      case 'routes': setRouteSets(EMPTY_SETS); setSheet(place ? 'place' : 'home'); M.current?.resetView(); return true;
      case 'report': if (reportType) setReportType(null); else setSheet(nav ? 'nav' : 'home'); return true;
      case 'pick': setSheet('report'); return true;
      case 'menu': closeMenu(); return true;
      case 'voice': setSheet('menu'); return true;
      case 'saved': setSheet('home'); return true;
      case 'favs': setSheet('home'); return true;
      case 'arrived': stopNav(); return true;
      case 'nav': if (nav?.route?.blind) blindStop(); else flash('بۆ وەستاندنی ڕێنیشاندان دوگمەی ✕ دابگرە', 'warn'); return true; // v92: blind mode: back twice stops, as the stop button does
      default:
        if (homeMode !== 'normal' && homeMode !== 'hidden') { setHomeMode('normal'); return true; }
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
        flash('بۆ داخستنی ئەپ، دووبارە بگەڕێوە', 'warn'); // v92: also said in the blind mode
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
      // v67: never during a trip (pulling down in the menu reloaded the page and the trip was lost)
      if (navNow.current) { y0 = null; return; }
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

  // (v46: the second checker that reloaded as soon as no trip was running was removed; the one above now waits
  // until the phone is idle on the home screen, so a search or a report being typed is never thrown away)

  /* ----- v58: dashboard numbers (this phone's own trips) ----- */
  const dash = useMemo(() => {
    const now = new Date();
    const h = now.getHours();
    const hello = h < 5 ? 'شەو باش' : h < 12 ? 'بەیانی باش' : h < 17 ? 'ڕۆژ باش' : h < 21 ? 'ئێوارە باش' : 'شەو باش';
    const day = `${WEEKDAYS[now.getDay()]} ${now.getDate()}/${now.getMonth() + 1}`;
    const since = Date.now() - 7 * 864e5;
    const week = trips.filter((x) => x.t >= since);
    const km = week.reduce((a, x) => a + x.d, 0) / 1000;
    const mins = Math.round(week.reduce((a, x) => a + x.s, 0) / 60);
    const avg = mins >= 3 ? Math.round(km / (mins / 60)) : 0;
    return { hello, day, n: week.length, km, mins, avg };
  }, [trips, clockTick]); // eslint-disable-line
  const goFav = (f) => planRoute({ id: f.id, name: f.name, address: f.address, pos: f.pos });
  // v60: the name of the area you are in, for the bar at the top of the home screen
  // v99: looked up again after 150 m (it was 1 km, so the name of the last quarter stayed on the screen in the next one),
  // and after a rough first GPS fix as soon as an exact one is here; a street's name is never shown as the area
  const [here, setHere] = useState('');
  const hereAt = useRef(null);
  useEffect(() => {
    if (!pos || nav || !online || document.visibilityState === 'hidden') return; // v105: nobody sees it with the screen locked
    const acc = gpsAcc.current, last = hereAt.current;
    if (!shouldAskHere(last, last ? haversine(last.pos, pos) : 0, acc, Date.now())) return;
    const ask = { pos, t: Date.now(), ok: false, exact: acc == null || acc <= HERE_EXACT, named: last?.named || null };
    hereAt.current = ask;
    withTimeout(addressOf(pos), 12000).catch(() => null).then((a) => {
      if (hereAt.current !== ask) return; // a newer question is on its way
      const text = a ? hereText(a, acc) : '';
      ask.ok = !!a; // v105: an answer with no name (open country) also counts: it was asked again every 15 s, also standing still
      if (text) { ask.named = pos; setHere(text); }
      else if (ask.named && haversine(ask.named, pos) > 500) { ask.named = null; setHere(''); } // no answer here: better the greeting than the wrong area
    });
  }, [pos, nav, online, clockTick]); // eslint-disable-line

  /* ---------------- render ---------------- */
  const active = routes[routeIdx];
  const blindUi = nav ? !!nav.route.blind : mode === 'blind'; // v82: big buttons and the blind panels
  const TurnIcon = navInfo ? TURN_ICONS[navInfo.step.icon] || ArrowUp : null;
  const ThenIcon = navInfo?.then ? TURN_ICONS[navInfo.then.icon] || ArrowUp : null;
  const modeTime = (m) => { const s = routeSets[m]; return Array.isArray(s) && s.length ? fmtDuration(Math.min(...s.map((r) => r.duration))) : s === 'loading' ? '…' : s === 'error' ? '—' : ''; };

  return (
    <div ref={rootRef} className={`kw ${dark ? 'dark' : ''} sheet-${sheet} ${blindUi ? 'kw-blind' : ''}`}>
      <div ref={mapEl} className="kw-map" aria-hidden={mode === 'blind' ? true : undefined} />
      {mapFail && (
        <div className="kw-map-fail">
          <b>نەخشەکە لەم ئامێرەدا دەست پێنەکرد</b>
          <span>ئەم مۆبایل یان وێبگەڕە ڕێگە بە کێشانی نەخشە (WebGL) نادات. وێبگەڕەکە نوێ بکەرەوە، یان لە ڕێکخستنەکانیدا «Hardware acceleration» چالاک بکە.</span>
          <button onClick={() => location.reload()}>دووبارە هەوڵ بدەرەوە</button>
        </div>
      )}

      {(sheet === 'place' || sheet === 'routes') && <button className="kw-round kw-menu-btn" onClick={openMenu} aria-label="مێنیو"><Menu size={24} /></button>}
      {sheet === 'home' && (
        <div className="kw-topbar">
          <button className="kw-tb-btn" onClick={openMenu} aria-label="مێنیو"><Menu size={22} /></button>
          <button className="kw-tb-here" onClick={recenter}><MapPin size={17} /><span dir="auto">{here || dash.hello}</span></button>
          <button className="kw-tb-btn" onClick={() => setSheet('search')} aria-label="گەڕان"><Search size={21} /></button>
        </div>
      )}
      {/* v82: the blind mode's own big buttons on the home screen */}
      {sheet === 'home' && !nav && mode === 'blind' && (
        <div className="kw-blind-home" role="group" aria-label="دۆخی نابینا">
          <button className="kw-blind-btn main" onClick={whereAmI}><MapPin size={30} /><span>لە کوێم؟</span></button>
          {(sttOn || SR) && <button className={`kw-blind-btn ${listening ? 'rec' : ''}`} aria-label="بە دەنگ بگەڕێ" onClick={() => { blindAnnounce.current = Date.now(); (sttOn ? voiceSearch : browserVoice)(); }}><Mic size={30} /><span aria-hidden="true">{listening ? 'گوێ دەگرم…' : 'بە دەنگ بگەڕێ'}</span></button>}
          <button className="kw-blind-btn" onClick={() => { blindAnnounce.current = Date.now(); setSheet('search'); }}><Search size={30} /><span>بۆ کوێ دەچیت؟</span></button>
          {whereText && <p className="kw-blind-said" dir="auto">{whereText}</p>}
        </div>
      )}

      {navInfo && (
        <div className="kw-navtop">
          <div className="kw-banner">
            <div className="kw-banner-main">
              <button className="kw-banner-menu" onClick={openMenu} aria-label="مێنیو"><Menu size={22} /></button>
              <div className="kw-turn"><TurnIcon size={44} strokeWidth={2.8} /><b>{fmtDist(navInfo.toNext)}</b></div>
              <div className="kw-turn-text"><strong>{navInfo.step.text}</strong>{streetName(navInfo.step) && <small dir="auto">{streetName(navInfo.step)}</small>}</div>
            </div>
            {navInfo.then && <div className="kw-then">پاشان <ThenIcon size={18} /></div>}
            {navInfo.lanes && (
              <div className="kw-lanes" dir="ltr">{navInfo.lanes.map((l, i) => <span key={i} className={l.valid ? 'on' : ''}>{laneGlyph(l.indications)}</span>)}</div>
            )}
          </div>
          {sheet === 'nav' && (
            <div className="kw-nav-side">
              <button className={`kw-round kw-snd-${soundMode}`} onClick={nextSound} aria-label="دەنگ">{soundMode === 'voice' ? <Volume2 size={21} /> : soundMode === 'both' ? <span className="kw-snd-pair"><Volume2 size={17} /><Bell size={13} /></span> : soundMode === 'chime' ? <Bell size={20} /> : <VolumeX size={21} />}</button>
              <button className="kw-round" onClick={() => setStyleOpen(true)} aria-label="شێوازی نەخشە"><Layers size={21} /></button>
              <button className="kw-round" onClick={() => { setAlong({ cat: null, list: null }); setSheet('along'); }} aria-label="گەڕان بەدرێژایی ڕێگا"><Search size={20} /></button>
            </div>
          )}
        </div>
      )}

      {friend && sheet === 'home' && (
        <div className="kw-friend-card">
          {friend.missing ? <b>ئەم گەشتە نەدۆزرایەوە یان تەواو بووە</b> : friend.done ? <b>هاوڕێکەت گەیشت ✓</b> : (
            <>
              <b>🚗 هاوڕێکەت بەڕێوەیە{friend.dest ? ` بۆ ${friend.dest}` : ''}</b>
              <small>{friend.eta ? `گەیشتن ${fmtClock(new Date(friend.eta))} · ` : ''}{friend.left ? `${fmtDist(friend.left)} ماوە · ` : ''}نوێکردنەوە {Math.max(0, Math.round((Date.now() - friend.at) / 60000))} خولەک لەمەوبەر</small>
            </>
          )}
          <button className="kw-icon" onClick={() => { setFriend(null); M.current?.setFriend(null); try { history.replaceState(history.state, '', location.pathname); } catch { /* ignore */ } }} aria-label="داخستن"><X size={18} /></button>
          {!friend.missing && friend.pos && <button className="kw-ghost" onClick={() => M.current?.flyTo(friend.pos, 15)}>نیشاندان</button>}
        </div>
      )}
      {offline && !offline.finished && <div className="kw-offline-toast">پاشەکەوتکردنی نەخشە… {Math.round((offline.done / Math.max(1, offline.total)) * 100)}٪</div>}
      {offline?.finished && <div className="kw-offline-toast done" onClick={() => setOffline(null)}>{offline.failed > offline.total / 3 ? 'هەندێک لە نەخشەکە پاشەکەوت نەکرا — ئینتەرنێت بپشکنە' : offline.full ? 'نزیکترین بەشەکانی ڕێگاکە پاشەکەوت کران ✓ — ڕێگاکە زۆر درێژە بۆ یەک جار' : 'پاشەکەوت کرا ✓ — لە «ڕێگا پاشەکەوتکراوەکان» دەیدۆزیتەوە'}</div>}
      {nearAlert && (sheet === 'home' || sheet === 'nav') && (
        <div className={`kw-near ${nav ? 'in-nav' : ''}`} style={{ '--c': reportById[nearAlert.type]?.color }}>
          <span className="kw-near-ic" dangerouslySetInnerHTML={{ __html: reportById[nearAlert.type]?.glyph || '⚠️' }} />
          <b>{reportById[nearAlert.type]?.label}</b>
          <em>{fmtDist(nearAlert.dist)}</em>
        </div>
      )}

      {sheet === 'pick' && (
        <>
          <div className="kw-pick-cross" ref={pickCross}><span /></div>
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
            {shownLimit && ((nav && nav.route.mode === 'car') || (!nav && speed >= 8 && mode !== 'blind')) && <div key={limitPulse} className={`kw-sign big ${limitPulse && Date.now() - limitPulse < 4000 ? 'pulse' : ''}`}>{shownLimit}</div>}
            {((nav && nav.route.mode === 'car') || (!nav && speed >= 8 && mode !== 'blind')) && <div className={`kw-speed ${speed > (shownLimit ? shownLimit + tol : 120) ? 'over' : shownLimit && speed > shownLimit - 3 ? 'near' : ''}`}><b>{speed || 0}</b><small>km/h</small></div>}
            {sheet !== 'nav' && <button className={`kw-round kw-layers-btn ${styleOpen ? 'on' : ''}`} onClick={() => setStyleOpen(!styleOpen)} aria-label="شێوازی نەخشە"><Layers size={22} /></button>}
            {(!follow || !pos) && <button className="kw-round" onClick={recenter} aria-label="شوێنی من">{gpsState === 'asking' ? <LoaderCircle className="spin" size={24} /> : nav ? <Navigation size={24} /> : <LocateFixed size={24} />}</button>}
          </div>
          {(sheet === 'home' || sheet === 'nav') && (
            <button className="kw-report-fab" onClick={() => { setReportType(null); setSheet('report'); }} aria-label="ڕاپۆرت"><AlertTriangle size={26} strokeWidth={2.4} /></button>
          )}
        </>
      )}

      {styleOpen && (sheet === 'home' || sheet === 'nav' || sheet === 'place' || sheet === 'routes') && (
        <div className="kw-style-bg" onClick={() => setStyleOpen(false)}>
          <div className="kw-style-pop" onClick={(e) => e.stopPropagation()}>
            <div className="kw-style-head"><b>شێوازی نەخشە</b><button className="kw-icon" onClick={() => setStyleOpen(false)} aria-label="داخستن"><X size={18} /></button></div>
            <div className="kw-style-grid">
              <button className={`kw-style-tile ${!sat ? 'on' : ''}`} onClick={() => setSat(false)}><i className="pv-map"><MapIcon size={22} /></i><span>ئاسایی</span></button>
              <button className={`kw-style-tile ${sat ? 'on' : ''}`} onClick={() => setSat(true)}><i className="pv-sat"><Satellite size={22} /></i><span>ساتەلایت</span></button>
              <button className={`kw-style-tile ${view3d ? 'on' : ''}`} onClick={() => setView3d(!view3d)}><i className="pv-3d"><b>3D</b></i><span>{view3d ? '3D چالاکە' : 'سێ ڕەهەندی'}</span></button>
            </div>
            <div className="kw-style-row"><span>{dark ? <Moon size={17} /> : <Sun size={17} />} ڕووکار</span>
              <div className="kw-seg">{[['auto', 'خۆکار'], ['light', 'ڕووناک'], ['dark', 'تاریک']].map(([k, l]) => <button key={k} className={theme === k ? 'on' : ''} aria-pressed={theme === k} onClick={() => setTheme(k)}>{l}</button>)}</div>
            </div>
          </div>
        </div>
      )}

      {sheet === 'home' && (
        homeMode === 'hidden' ? (
        <div className="kw-sheet kw-home kw-home-hidden">
          <Grab onTap={() => setHomeMode('normal')} onUp={() => setHomeMode('normal')} />
          <div className="kw-home-bar">
            <button className="kw-home-bar-search" onClick={() => setSheet('search')}><Search size={19} /><span>بۆ کوێ دەچیت؟</span></button>
            <button className="kw-home-toggle" onClick={() => setHomeMode('normal')} aria-label="هێنانەوەی داشبۆرد"><ChevronUp size={22} /></button>
          </div>
        </div>
        ) : (
        <div className="kw-sheet kw-home">
          <div className="kw-home-top">
            <Grab
              onTap={() => setHomeMode(homeMode === 'open' ? 'normal' : 'open')}
              onUp={() => setHomeMode(homeMode === 'mini' ? 'normal' : 'open')}
              onDown={() => setHomeMode(homeMode === 'open' ? 'normal' : homeMode === 'normal' ? 'mini' : 'hidden')}
            />
          </div>
          {/* v71: the arrow sits beside the search bar (as when the panel is down), not on top of it */}
          <div className="kw-home-row">
            <div className="kw-searchbar">
              <button className="kw-searchbar-btn" onClick={() => setSheet('search')}><Search size={22} /><span>بۆ کوێ دەچیت؟</span></button>
              {sttOn && <button className="kw-mic" onClick={voiceSearch} aria-label="گەڕانی دەنگی"><Mic size={22} /></button>}
            </div>
            <button className="kw-home-toggle kw-home-down" onClick={() => setHomeMode('hidden')} aria-label="داخستنی داشبۆرد"><ChevronDown size={22} /></button>
          </div>
          {/* v60: favourites always shown, with their own title, also when the panel is small */}
          <div className="kw-favs-head">
            <b><Star size={15} fill="currentColor" /> شوێنە دڵخوازەکان</b>
            <button onClick={() => setSheet('favs')}>{favs.length ? `هەمووی (${favs.length})` : 'ڕێکخستن'}</button>
          </div>
          <div className="kw-favs-strip">
            <FavTile emoji={<House size={20} />} label="ماڵ" sub={places.home ? places.home.name : 'دیاری بکە'} empty={!places.home} onClick={() => (places.home ? planRoute({ ...places.home, name: 'ماڵ' }) : (setSavingFor('home'), setSheet('search')))} />
            <FavTile emoji={<Briefcase size={20} />} label="کار" sub={places.work ? places.work.name : 'دیاری بکە'} empty={!places.work} onClick={() => (places.work ? planRoute({ ...places.work, name: 'کار' }) : (setSavingFor('work'), setSheet('search')))} />
            {favs.map((f) => <FavTile key={f.id} emoji={f.emoji} label={f.name} sub={pos ? fmtDist(haversine(pos, f.pos)) : ''} onClick={() => goFav(f)} />)}
            <FavTile emoji={<Plus size={20} />} label="زیادکردن" sub="شوێنی دڵخواز" empty onClick={() => { setSavingFor('fav'); setSheet('search'); }} />
          </div>
          {homeMode !== 'mini' && (
            <>
              <div className="kw-dash-greet"><b>{dash.hello}</b><small>{dash.day}</small>{homeMode === 'normal' && dash.n > 0 && <small className="kw-dash-week">ئەم هەفتەیە: {dash.n} گەشت · {dash.km.toFixed(dash.km < 10 ? 1 : 0)} کم</small>}</div>
              <div className="kw-dash-cats">
                {CATEGORIES.map((c) => (
                  <button key={c.id} className={catBusy === c.id ? 'busy' : ''} onClick={() => { searchCategory(c); setSheet('search'); }}><span>{c.emoji}</span>{c.label}</button>
                ))}
              </div>
              {homeMode === 'open' && (
                <div className="kw-dash-stats">
                  <div><b>{dash.n}</b><small>گەشت لەم هەفتەیەدا</small></div>
                  <div><b>{dash.km.toFixed(dash.km < 10 ? 1 : 0)}</b><small>کیلۆمەتر</small></div>
                  <div><b>{dash.mins < 60 ? dash.mins : (dash.mins / 60).toFixed(1)}</b><small>{dash.mins < 60 ? 'خولەک لە ڕێگا' : 'کاتژمێر لە ڕێگا'}</small></div>
                  <div><b>{dash.avg || '—'}</b><small>مامناوەندی خێرایی</small></div>
                </div>
              )}
            </>
          )}
          {savedRoutes.length > 0 && (
            <button className={`kw-offline-btn kw-saved-open ${online ? '' : 'alert'}`} onClick={() => setSheet('saved')}>
              <Download size={16} /> {online ? `ڕێگا پاشەکەوتکراوەکان (${savedRoutes.length})` : `ئینتەرنێت نییە — ڕێگا پاشەکەوتکراوەکانت لێرەن (${savedRoutes.length})`}
            </button>
          )}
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
        )
      )}

      {sheet === 'saved' && (
        <div className="kw-full">
          <div className="kw-full-head">
            <button className="kw-icon" onClick={() => setSheet('home')} aria-label="گەڕانەوە"><ChevronLeft size={24} style={{ transform: 'scaleX(-1)' }} /></button>
            <b className="kw-full-title">ڕێگا پاشەکەوتکراوەکان</b>
          </div>
          <div className="kw-full-body">
            <p className="kw-hint">{offlineRoadsReady() ? 'ئەم ڕێگایانە بەبێ ئینتەرنێتیش کار دەکەن. ڕێگاکانی عێراقیش لەسەر مۆبایلەکەتن، بۆیە ئەگەر لابدەیت ڕێگای نوێ بەبێ ئینتەرنێت دەدۆزرێتەوە.' : 'ئەم ڕێگایانە بەبێ ئینتەرنێتیش کار دەکەن. ئەگەر لە ڕێگاکە لابدەیت، ڕێگای نوێ پێویستی بە ئینتەرنێتە.'}</p>
            {savedRoutes.length === 0 && <p className="kw-hint">هێشتا هیچ ڕێگایەکت پاشەکەوت نەکردووە.</p>}
            {savedRoutes.map((x) => (
              <div key={x.id} className="kw-row kw-row-del">
                <button className="kw-row-main" onClick={() => openSaved(x)}>
                  <span className="kw-row-ic"><Navigation size={18} /></span>
                  <span className="kw-row-txt"><b>{x.name}</b><small>{fmtDist(x.route.distance)} · {new Date(x.at).toLocaleDateString('en-GB')}</small></span>
                </button>
                <button className="kw-row-x" onClick={() => removeSaved(x.id)} aria-label="سڕینەوە"><Trash2 size={18} /></button>
              </div>
            ))}
          </div>
        </div>
      )}

      {sheet === 'favs' && (
        <div className="kw-full">
          <div className="kw-full-head">
            <button className="kw-icon" onClick={() => setSheet('home')} aria-label="گەڕانەوە"><ChevronLeft size={24} style={{ transform: 'scaleX(-1)' }} /></button>
            <b className="kw-full-title">شوێنە دڵخوازەکان</b>
          </div>
          <div className="kw-full-body">
            <button className="kw-offline-btn" onClick={() => { setSavingFor('fav'); setSheet('search'); }}><Plus size={16} /> زیادکردنی شوێنی دڵخواز</button>
            {favs.length === 0 && <p className="kw-hint">هێشتا هیچ شوێنێکی دڵخوازت نییە. لە پەڕەی هەر شوێنێک ⭐ دابگرە.</p>}
            {favs.length > 0 && <p className="kw-hint">ئایکۆنەکە دابگرە بۆ گۆڕینی، ✏️ بۆ گۆڕینی ناو، ⬆ بۆ پێشخستن. ئەمانە تەنها لەسەر ئەم مۆبایلە پاشەکەوت دەکرێن.</p>}
            {favs.map((f, i) => (
              <div key={f.id} className="kw-row kw-row-del kw-fav-row">
                <button className="kw-fav-emoji" onClick={() => nextEmoji(f)} aria-label="گۆڕینی ئایکۆن">{f.emoji}</button>
                <button className="kw-row-main" onClick={() => goFav(f)}>
                  <span className="kw-row-txt"><b>{f.name}</b><small>{f.address || (pos ? fmtDist(haversine(pos, f.pos)) : '')}</small></span>
                </button>
                <button className="kw-row-x" onClick={() => renameFav(f)} aria-label="گۆڕینی ناو"><Pencil size={17} /></button>
                {i > 0 && <button className="kw-row-x" onClick={() => moveFavUp(i)} aria-label="پێشخستن"><MoveUp size={17} /></button>}
                <button className="kw-row-x" onClick={() => removeFav(f.id)} aria-label="سڕینەوە"><Trash2 size={17} /></button>
              </div>
            ))}
          </div>
        </div>
      )}

      {sheet === 'search' && (
        <div className="kw-full">
          <div className="kw-full-head">
            <button className="kw-icon" onClick={() => { setSheet(savingFor === 'fav' ? 'favs' : 'home'); setSavingFor(null); setQuery(''); }} aria-label="گەڕانەوە"><ChevronLeft size={24} style={{ transform: 'scaleX(-1)' }} /></button>
            <div className="kw-input"><Search size={19} /><input autoFocus={!listening} value={query} onChange={(e) => { typedAt.current = Date.now(); setQuery(e.target.value); setVoiceHeard(null); }} placeholder={listening ? 'قسە بکە… (بۆ تەواوکردن 🎙 دابگرە)' : savingFor ? (savingFor === 'home' ? 'ناونیشانی ماڵ بنووسە' : savingFor === 'fav' ? 'شوێنی دڵخواز بدۆزەرەوە' : 'ناونیشانی کار بنووسە') : 'شوێن، شەقام یان شار'} />
              {searching ? <LoaderCircle className="spin" size={18} /> : query ? <button className="kw-icon sm" onClick={() => setQuery('')} aria-label="سڕینەوەی نووسین"><X size={17} /></button> : null}
              {/* v92: in the blind mode the voice search button stays also when there is text, so "say first / second / third" works on the results page */}
              {(!query || mode === 'blind') && (sttOn || (mode === 'blind' && SR)) ? <button className={`kw-icon sm ${listening ? 'rec' : ''}`} onClick={sttOn ? voiceSearch : browserVoice} aria-label="گەڕانی دەنگی"><Mic size={18} /></button> : null}
            </div>
          </div>
          <div className="kw-full-body">
            {/* v91: a screen reader hears how many places were found (the blind mode reads them out itself) */}
            {mode !== 'blind' && <span className="kw-sr" role="status" aria-live="polite">{query.trim().length >= 2 ? (searching ? 'دەگەڕێم…' : results.length ? `${results.length} ئەنجام دۆزرایەوە` : '') : ''}</span>}
            {voiceHeard && query === voiceHeard.q && (
              <div className="kw-heard">
                <small>{voiceHeard.heard && voiceHeard.heard !== voiceHeard.q ? `بیستم: «${voiceHeard.heard}»` : 'ئەوەی بیستم'}</small>
                {voiceHeard.sug.length > 0 && <small>یان مەبەستت ئەمە بوو؟</small>}
                <div className="kw-heard-chips">
                  {voiceHeard.sug.map((x) => <button key={x.name} onClick={() => { setVoiceHeard({ ...voiceHeard, q: x.name, sug: [{ name: voiceHeard.q }, ...voiceHeard.sug.filter((y) => y.name !== x.name)] }); setQuery(x.name); }}>{x.name}</button>)}
                </div>
              </div>
            )}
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
            {savingFor === 'fav' && !query && <p className="kw-hint">شوێنێک بگەڕێ، یان پەنجە لەسەر نەخشە ڕابگرە و پاشان ⭐ دابگرە.</p>}
            {!query && !savingFor && favs.length > 0 && <div className="kw-list-title">⭐ دڵخوازەکان</div>}
            {!query && !savingFor && favs.map((f) => (
              <button key={f.id} className="kw-row" onClick={() => openPlace({ id: f.id, name: f.name, address: f.address, pos: f.pos })}>
                <span className="kw-row-ic fav">{f.emoji}</span>
                <span className="kw-row-txt"><b>{f.name}</b><small>{f.address}</small></span>
                {pos && <span className="kw-row-dist">{fmtDist(haversine(pos, f.pos))}</span>}
              </button>
            ))}
            {!query && !savingFor && recents.map((r, i) => (
              <div key={'r' + i} className="kw-row kw-row-del">
                <button className="kw-row-main" onClick={() => openPlace(r)}>
                  <span className="kw-row-ic"><Clock size={18} /></span>
                  <span className="kw-row-txt"><b>{r.name}</b><small>{r.address}</small></span>
                </button>
                <button className="kw-row-x" onClick={() => removeRecent(i)} aria-label="سڕینەوە"><Trash2 size={18} /></button>
              </div>
            ))}
            {query.trim().length >= 2 && !searching && results.length === 0 && <p className="kw-hint" role="status">{navigator.onLine === false && !offlinePlacesReady() ? 'ئینتەرنێت نییە. کاتێک گەڕایەوە دووبارە بگەڕێ.' : 'هیچ ئەنجامێک نییە. بە ئینگلیزی یان عەرەبی تاقی بکەرەوە.'}</p>}
          </div>
        </div>
      )}

      {sheet === 'place' && place && (
        <div className="kw-sheet">
          <Grab onDown={() => goBack()} />
          <div className="kw-place-head">
            <div><h2>{place.name === '…' ? <LoaderCircle className="spin" size={20} /> : place.name}</h2><p>{place.address}</p>{pos && <span className="kw-chip">{fmtDist(haversine(pos, place.pos))} لێرەوە</span>}</div>
            <button className="kw-icon" aria-label="داخستن" onClick={() => { setPlace(null); setSheet('home'); }}><X size={20} /></button>
          </div>
          {mode === 'blind' ? (
            <button className="kw-go kw-blind-go" onClick={() => { startCompass().catch(() => {}); primeAudio(); planRoute(place, { go: true }); }}><Accessibility size={22} /> بە پێ دەست پێ بکە</button>
          ) : <button className="kw-go" onClick={() => planRoute()}><Navigation size={20} /> ڕێگاکان پیشان بدە</button>}
          {mode === 'blind' && <button className="kw-link" onClick={() => planRoute()}>ڕێگاکە پیشان بدە بەبێ دەستپێکردن</button>}
          <div className="kw-actions">
            <button onClick={() => { setPlaces((ps) => ({ ...ps, home: place })); flash('وەک ماڵ پاشەکەوت کرا'); }}><House size={18} />ماڵ</button>
            <button onClick={() => { setPlaces((ps) => ({ ...ps, work: place })); flash('وەک کار پاشەکەوت کرا'); }}><Briefcase size={18} />کار</button>
            {(() => { const f = favOf(place); return <button className={`kw-star ${f ? 'on' : ''}`} onClick={() => (f ? (removeFav(f.id), flash('لە دڵخوازەکان لابرا')) : addFav(place))}><Star size={18} fill={f ? 'currentColor' : 'none'} />{f ? 'دڵخوازە' : 'دڵخواز'}</button>; })()}
            <button onClick={() => { const nm = place.name && place.name !== '…' ? place.name : ''; const url = placeLink(place.pos, nm); const text = `📍 ${nm || 'شوێن'}\n${url}`; if (navigator.share) navigator.share({ title: nm || 'Kurd Nakhsha', text }).catch(() => {}); else { navigator.clipboard?.writeText(text); flash('لینک کۆپی کرا — بینێرە بۆ هاوڕێکەت'); } }}><Share2 size={18} />ناردن</button>
          </div>
        </div>
      )}

      {sheet === 'routes' && (
        <div className="kw-sheet">
          <Grab onDown={() => goBack()} />
          <div className="kw-routes-head"><button className="kw-icon" aria-label="داخستن" onClick={() => { setRouteSets(EMPTY_SETS); setSheet(place ? 'place' : 'home'); M.current?.resetView(); }}><X size={20} /></button><div><small>بۆ</small><b>{place?.name}</b></div></div>
          <div className="kw-modes">
            {Object.entries(MODES).map(([k, m]) => (
              <button key={k} className={mode === k ? 'on' : ''} aria-pressed={mode === k} onClick={() => chooseMode(k)} aria-pressed={mode === k}><i><m.Icon size={20} /></i><span>{m.label}</span><b>{modeTime(k)}</b></button>
            ))}
          </div>
          {active && (
            <div className="kw-nb-panel kw-rs-sum">
              <div className="kw-nb-side"><small>کات</small><TripTime sec={active.duration} /><em>گەیشتن {fmtClock(new Date(Date.now() + active.duration * 1000))}</em></div>
              <button className="kw-nb-center kw-rs-go" onClick={() => startNav(false)} aria-label="ئێستا بڕۆ"><Navigation size={24} /><span>بڕۆ</span></button>
              <div className="kw-nb-side"><small>دووری</small><b>{fmtDist(active.distance)}</b><em>{routes.length > 1 ? `${routes.length} ڕێگا` : 'ڕێگای پێشنیارکراو'}</em></div>
            </div>
          )}
          {routesLoading && <div className="kw-loading"><LoaderCircle className="spin" size={22} /> دۆزینەوەی باشترین ڕێگا…</div>}
          {routeSets[mode] === 'error' && <p className="kw-hint">ڕێگا نەدۆزرایەوە. دووبارە هەوڵ بدەرەوە.</p>}
          {routes.length > 1 && <p className="kw-routes-count">{routes.length} ڕێگا دۆزرایەوە، باشترینیان هەڵبژێردرا{bestReason ? `. ${bestReason}` : ''}</p>}
          {routes.map((r, i) => {
            const info = routeInfo.list[i] || { counts: {} };
            const fastest = routes[routeInfo.fastest];
            const extra = fastest && i !== routeInfo.fastest ? Math.round((r.duration - fastest.duration) / 60) : 0;
            const multi = routes.length > 1;
            return (
              <button key={i} className={`kw-route ${i === routeIdx ? 'on' : ''} ${multi && i === routeInfo.best ? 'best' : ''}`} onClick={() => pickRoute(i)}>
                <div className="kw-route-main"><b>{fmtDuration(r.duration)}</b><span>{fmtDist(r.distance)}</span>{extra > 0 && <small className="kw-route-extra">+{extra} خولەک</small>}</div>
                <div className="kw-route-sub">{r.truck && <em className="kw-truck-tag">🚚 بارهەڵگر</em>}{r.via ? `ڕێگای ${r.via}` : 'ڕێگای پێشنیارکراو'}</div>
                {multi && (
                  <div className="kw-route-tags">
                    {i === routeInfo.best && <em className="t-best">⭐ باشترین</em>}
                    {i === routeInfo.fastest && <em className="t-fast">خێراترین</em>}
                    {i === routeInfo.shortest && <em className="t-short">کورتترین</em>}
                  </div>
                )}
                {Object.keys(info.counts).length > 0 && (
                  <div className="kw-route-reports">{Object.entries(info.counts).map(([t, n]) => <span key={t} title={reportById[t]?.label} style={{ color: reportById[t]?.color }}>{reportById[t]?.label} {n > 1 ? `×${n}` : ''}</span>)}</div>
                )}
                <div className="kw-route-eta">گەیشتن {fmtClock(new Date(Date.now() + r.duration * 1000))}</div>
              </button>
            );
          })}
          {active && weather && <p className="kw-weather">ئاگاداربە لەسەر ئەم ڕێگایە: {weather}</p>}
          {active && mode === 'car' && (
            <button className="kw-offline-btn" onClick={() => saveRouteMap(active)}><Download size={16} /> نەخشەی ئەم ڕێگایە بۆ بێ ئینتەرنێت پاشەکەوت بکە</button>
          )}
          {active && (
            <div className="kw-go-row">
              <button className="kw-go" onClick={() => startNav(false)}><Navigation size={20} /> ئێستا بڕۆ</button>
              <button className="kw-ghost" onClick={() => startNav(true)} title="بۆ تاقیکردنەوە بەبێ ڕۆیشتن"><Play size={18} /> تاقیکردنەوە</button>
            </div>
          )}
        </div>
      )}

      {sheet === 'nav' && navInfo && nav.route.blind && (
        <div className="kw-navbar kw-blind-nav" role="group" aria-label="ڕێنیشاندانی نابینا">
          <p className="kw-blind-next" dir="auto">{navInfo.step.maneuver?.type === 'arrive' ? `${fmtDist(navInfo.remaining)} ماوە بۆ شوێنی مەبەست` : `پاش ${fmtDist(navInfo.toNext)}: ${navInfo.step.text}`}</p>
          {whereText && <p className="kw-blind-said" dir="auto">{whereText}</p>}
          <div className="kw-blind-grid">
            <button className="kw-blind-btn main" onClick={whereAmI}><MapPin size={30} /><span>لە کوێم؟</span></button>
            <button className="kw-blind-btn" onClick={whichWay}><Compass size={30} /><span>ڕێگاکە لە کوێیە؟</span></button>
            <button className="kw-blind-btn" onClick={repeatNext}><Repeat size={30} /><span>دووبارە بیڵێ</span></button>
            <button className="kw-blind-btn stop" onClick={blindStop} aria-label="وەستاندنی ڕێنیشاندان، دوو جار دەستی لێ بدە"><X size={30} /><span>وەستان</span></button>
          </div>
          {demo && <span className="kw-demo-tag">تاقیکردنەوە</span>}
        </div>
      )}
      {sheet === 'nav' && navInfo && !nav.route.blind && (
        <div className="kw-navbar kw-nb">
          {/* v60: time · round button (whole route) · distance, like the new design; tools and the red stop below */}
          <div className="kw-nb-panel">
            <button className="kw-nb-side" onClick={showOverview}><small>کات</small><TripTime sec={navInfo.remainingSec} /><em>گەیشتن {fmtClock(navInfo.eta)}</em></button>
            <button className="kw-nb-center" onClick={showOverview} aria-label="بینینی هەموو ڕێگاکە"><Route size={26} /></button>
            <button className="kw-nb-side" onClick={showOverview}><small>دووری</small><b>{fmtDist(navInfo.remaining)}</b><em dir="auto">{place?.name ? `بۆ ${place.name}` : 'ماوە'}</em></button>
          </div>
          <div className="kw-nb-row">
            <button className="kw-nb-ic" onClick={shareEta} aria-label="ناردنی کاتی گەیشتن"><Share2 size={20} /></button>
            <button className="kw-nb-ic" onClick={() => setStyleOpen(true)} aria-label="شێوازی نەخشە"><Layers size={20} /></button>
            <button className="kw-nb-ic" onClick={openMenu} aria-label="مێنیو"><MoreHorizontal size={22} /></button>
            <button className="kw-stop" onClick={stopNav} aria-label="وەستان"><X size={22} /></button>
          </div>
          {demo && <span className="kw-demo-tag">تاقیکردنەوە</span>}
        </div>
      )}

      {sheet === 'along' && nav && (
        <div className="kw-sheet kw-along-sheet">
          <Grab onDown={() => setSheet('nav')} />
          <div className="kw-place-head"><h2>لەسەر ڕێگاکەم</h2><button className="kw-icon" aria-label="داخستن" onClick={() => setSheet('nav')}><X size={20} /></button></div>
          <div className="kw-cats">{CATEGORIES.map((c) => <button key={c.id} className={along.cat?.id === c.id ? 'on' : ''} aria-pressed={along.cat?.id === c.id} onClick={() => searchAlong(c)}>{c.emoji} {c.label}</button>)}</div>
          {along.list === 'loading' && <div className="kw-loading"><LoaderCircle className="spin" size={22} /> دەگەڕێم…</div>}
          {along.list === 'error' && <p className="kw-hint">نەدۆزرایەوە — دووبارە هەوڵ بدەرەوە.</p>}
          {Array.isArray(along.list) && !along.list.length && <p className="kw-hint">هیچ {along.cat?.label} لە نزیک ڕێگاکەت نەدۆزرایەوە.</p>}
          {Array.isArray(along.list) && along.list.map((x) => (
            <div key={x.id} className="kw-along-row">
              <span className="kw-along-ic">{x.emoji}</span>
              <span className="kw-along-txt"><b dir="auto">{x.name}</b><small>پاش {fmtDist(x.ahead)}{x.off > 80 ? ` · ${fmtDist(x.off)} لە ڕێگاکەوە` : ''}</small></span>
              <button onClick={() => addStop(x)}>وەستان</button>
            </div>
          ))}
        </div>
      )}

      {sheet === 'report' && (
        <div className="kw-sheet kw-report-sheet">
          <Grab onDown={() => goBack()} />
          <div className="kw-place-head"><h2>{reportType ? reportById[reportType].label : 'چی دەبینیت؟'}</h2><button className="kw-icon" aria-label="داخستن" onClick={() => { setReportType(null); setSheet(nav ? 'nav' : 'home'); }}><X size={20} /></button></div>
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
              <div className="kw-subs">{reportById[reportType].subs.map((s) => <button key={s} className={reportSub === s ? 'on' : ''} aria-pressed={reportSub === s} onClick={() => setReportSub(s)}>{s}</button>)}</div>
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
          <p className="kw-note">{reportType && PERMANENT.includes(reportType) ? 'ئەمە هەمیشەیی دەمێنێتەوە و هەموو بەکارهێنەران دەیبینن. تەنها ئەگەر بە چاوی خۆت بینیوتە دایبنێ. ئەگەر بە هەڵە بوو، دەستی لێ بدە و بیسڕەوە.' : 'ڕاپۆرتە کاتییەکان دوای چەند کاتژمێرێک لادەبرێن.'}</p>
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
          <aside className="kw-drawer" role="dialog" aria-modal="true" aria-label="لیست" tabIndex={-1} ref={dialogFocus} onKeyDown={(e) => { if (e.key === 'Escape') closeMenu(); }} onClick={(e) => e.stopPropagation()} {...swipeToClose(closeMenu)}>
            <div className="kw-drawer-head"><img src="/icon-192.png" alt="" /><div onClick={() => { adminTaps.current += 1; const left = 5 - adminTaps.current; if (left <= 0) { setShowAdmin(true); if (left === 0) flash(cloud.on ? 'بەشی بەڕێوەبەر کرایەوە ↓' : 'سەرەتا Firebase پێویستە (firebase.json)', cloud.on ? 'ok' : 'err'); } else if (adminTaps.current >= 2) flash(`${left} جاری تر`); }}><b>Kurd Nakhsha</b><small>ڕێگای باشتر بۆ هەمووان</small></div><button className="kw-icon kw-drawer-x" onClick={closeMenu} aria-label="داخستن"><X size={22} /></button></div>
            {(showAdmin || admin) && cloud.on && (
              <button className="kw-setting kw-admin-row" onClick={() => (admin ? adminSignOut() : NATIVE ? flash('بۆ بەڕێوەبەر، ئەپەکە لە Chrome بکەرەوە (Google ڕێگە نادات لە ناو ئەپ)', 'warn') : adminSignIn().catch((e) => flash(`چوونەژوورەوە سەرکەوتوو نەبوو (${e.code || 'error'})`, 'err')))}>
                <span><Crosshair size={19} /> بەڕێوەبەر</span>
                <small dir="ltr">{isAdmin ? `✓ ${admin} · دەرچوون` : admin ? `${admin.slice(4)} — بەڕێوەبەر نییە · دەرچوون` : 'چوونەژوورەوە بە Google'}</small>
              </button>
            )}
            <div className="kw-setting"><span>{dark ? <Moon size={19} /> : <Sun size={19} />} ڕووکاری نەخشە</span>
              <div className="kw-seg">{[['auto', 'خۆکار'], ['light', 'ڕووناک'], ['dark', 'تاریک']].map(([k, l]) => <button key={k} className={theme === k ? 'on' : ''} aria-pressed={theme === k} onClick={() => setTheme(k)}>{l}</button>)}</div>
            </div>
            <div className="kw-setting"><span><Box size={19} /> شێوەی نەخشە</span>
              <div className="kw-seg">{[[false, 'ئاسایی'], [true, '3D']].map(([k, l]) => <button key={l} className={view3d === k ? 'on' : ''} aria-pressed={view3d === k} onClick={() => { setView3d(k); }}>{l}</button>)}</div>
            </div>
            <div className="kw-setting"><span><Layers size={19} /> وێنەی نەخشە</span>
              <div className="kw-seg">{[[false, 'نەخشە'], [true, 'ساتەلایت']].map(([k, l]) => <button key={l} className={sat === k ? 'on' : ''} aria-pressed={sat === k} onClick={() => setSat(k)}>{l}</button>)}</div>
            </div>
            <button className="kw-setting" onClick={() => { closeMenu(); setSheet('favs'); }}><span><Star size={19} /> شوێنە دڵخوازەکان</span><small>{favs.length ? `${favs.length} شوێن` : 'هیچ نییە'}</small></button>
            <div className="kw-setting kw-speed-set"><span><Gauge size={19} /> سنووری خێرایی</span>
              <button className="kw-speed-opt" onClick={() => setSpeedCfg((c) => ({ ...c, announce: c.announce === false }))}><small>گوتنی سنووری نوێ بە دەنگ</small><i className={`kw-switch ${speedCfg.announce !== false ? 'on' : ''}`} /></button>
              <button className="kw-speed-opt" onClick={() => setSpeedCfg((c) => ({ ...c, warn: c.warn === false }))}><small>ئاگادارکردنەوە کاتێک خێراتر دەڕۆیت</small><i className={`kw-switch ${speedCfg.warn !== false ? 'on' : ''}`} /></button>
              <div className="kw-speed-opt"><small>ئاگادارکردنەوە دوای</small>
                <div className="kw-seg">{[0, 5, 10].map((t) => <button key={t} className={(speedCfg.tol ?? 5) === t ? 'on' : ''} aria-pressed={(speedCfg.tol ?? 5) === t} onClick={() => setSpeedCfg((c) => ({ ...c, tol: t }))}>{t ? `+${t}` : 'یەکسەر'}</button>)}</div>
              </div>
            </div>
            <div className="kw-setting kw-vehicle-row"><span><Car size={19} /> ئایکۆنی ئۆتۆمبێل</span>
              <div className="kw-vehicles">
                {Object.entries(VEHICLES).map(([k, v]) => (
                  <button key={k} className={vehicle === k ? 'on' : ''} aria-pressed={vehicle === k} onClick={() => { setVehicle(k); flash(`${v.label} هەڵبژێردرا`); }}>
                    <span dangerouslySetInnerHTML={{ __html: vehicleSvg(k, 46) }} /><small>{v.label}</small>
                  </button>
                ))}
              </div>
            </div>
            <div className="kw-setting"><span><Route size={19} /> شێوازی گەشت</span>
              <div className="kw-seg">{Object.entries(MODES).map(([k, m]) => <button key={k} className={mode === k ? 'on' : ''} aria-pressed={mode === k} onClick={() => chooseMode(k)}>{m.label}</button>)}</div>
            </div>
            {mode === 'blind' && (
              <div className="kw-setting kw-blind-help"><span><Accessibility size={19} /> دۆخی نابینا</span>
                <small>ڕێگای پیادە بە دەنگ و لەرینەوە. لە کاتی ڕۆیشتندا: «لە کوێم؟» ناوی شەقام و نزیکترین شوێن دەڵێت، «ڕێگاکە لە کوێیە؟» بە قیبلەنوما ئاڕاستەکە بە کاتژمێر دەڵێت (١٢ = ڕاست لە پێشت، ٣ = لای ڕاست، ٩ = لای چەپ)، و «وەستان» پێویستی بە دوو دەستلێدانە. دوای خوێندنەوەی ئەنجامی گەڕان، مایکەکە دابگرە و بڵێ «یەکەم»، «دووەم» یان «سێیەم».{NATIVE && apkMine?.build >= 20 ? ' دوو جار دوگمەی کەمکردنەوەی دەنگ: «لە کوێم؟»، دوو جار دوگمەی زیادکردنی دەنگ: دووبارەکردنەوەی ڕێنمایی.' : ''}</small>
                {canVibrate() ? (
                  <>
                    <ul className="kw-vib-list">{VIB_HELP.map(([a, b]) => <li key={b}><b>{a}</b>: {b}</li>)}</ul>
                    <button className="kw-ghost" onClick={testVibration}>تاقیکردنەوەی لەرینەوە</button>
                  </>
                ) : <small>ئەم مۆبایلە یان وێبگەڕە لەرینەوە پشتگیری ناکات (بۆ نموونە ئایفۆن)، تەنها دەنگ هەیە.</small>}
                {!NATIVE && canVibrate() && <small>لە Chrome: ئەگەر مۆبایلەکە لە دۆخی بێدەنگدا (Silent) بێت، لەرینەوە کار ناکات. بیخە سەر دەنگ یان لەرینەوە.</small>}
                {/* v94: the Kurdish voice for what has no recording (instead of the Arabic voice) */}
                {kv && kv.status !== 'unsupported' && (
                  <div className="kw-kv">
                    <b>دەنگی کوردی بۆ ئەوەی تۆمار نەکراوە</b>
                    <small>ناوی شوێن و شەقام بە دەنگی کوردی دەگوترێن، لە ڕێگەی سێرڤەری کورد نەخشەوە (ئینتەرنێتی دەوێت). ئەگەر ئینتەرنێت نەبوو، دەنگی مۆبایلەکە دەیڵێت.</small>
                    <small>{kv.status === 'ready' ? 'بێ ئینتەرنێتیش: دابەزیوە و ئامادەیە.'
                      : kv.status === 'downloading' ? `دادەبەزێت… ${Math.round(kv.progress * 100)}٪`
                      : kv.status === 'checking' ? 'ئامادە دەکرێت…'
                      : kv.status === 'error' ? 'داگرتن تەواو نەبوو. لە شوێنی خۆی بەردەوام دەبێت.'
                      : `بۆ بێ ئینتەرنێت: ${kvMod.current?.KV_MB || 73} مێگابایت، تەنها جارێک. باشترە بە Wi-Fi.`}</small>
                    <div className="kw-seg kw-seg-4">{(kvMod.current?.KV_VOICES || []).map(([n]) => <button key={n} className={kv.voice === n ? 'on' : ''} aria-pressed={kv.voice === n} onClick={() => kvMod.current?.kvSetVoice(n)}>{n}</button>)}</div>
                    {kv.status === 'ready' ? (
                      <>
                        <div className="kw-kv-row"><button className="kw-ghost" onClick={kvListen}>گوێ لە دەنگەکە بگرە</button><button className="kw-ghost" onClick={() => { if (window.confirm('دەنگی کوردی لەم مۆبایلە بسڕدرێتەوە؟')) kvMod.current?.kvRemove(); }}>سڕینەوەی داگیراو</button></div>
                      </>
                    ) : (
                      <div className="kw-kv-row"><button className="kw-ghost" onClick={kvListen}>گوێ لە دەنگەکە بگرە</button>{kv.status !== 'downloading' && kv.status !== 'checking' && <button className="kw-ghost" onClick={() => { kvArm.current = Date.now(); kvStart(); }}>{kv.status === 'error' ? 'بەردەوامبوونی داگرتن' : 'داگرتن بۆ بێ ئینتەرنێت'}</button>}</div>
                    )}
                    <small className="kw-kv-credit">{kvMod.current?.KV_CREDIT} — <a href={kvMod.current?.KV_SOURCE_URL} target="_blank" rel="noreferrer">سەرچاوە</a> · <a href={kvMod.current?.KV_LICENSE_URL} target="_blank" rel="noreferrer">مۆڵەت</a></small>
                  </div>
                )}
              </div>
            )}
            <button className="kw-setting kw-sos-row" onClick={() => { closeMenu(); shareSos(); }}><span><Siren size={19} /> SOS — ناردنی شوێنی ئێستام</span><small>بۆ هەر کەسێک</small></button>
            {nav && cloud.on && (
              <button className="kw-setting" onClick={() => { closeMenu(); if (trip) flash('گەشتەکەت پێشتر بە زیندوویی هاوبەش کراوە'); else startLiveTrip(); }}><span><Share2 size={19} /> گەشتی زیندوو</span><small>{trip ? 'هاوبەش کراوە ✓' : 'هاوڕێکەت ئۆتۆمبێلەکەت دەبینێت'}</small></button>
            )}
            {nav && (
              <button className="kw-setting" onClick={() => { closeMenu(); saveRouteMap(nav.route); }}><span><Download size={19} /> نەخشەی بێ ئینتەرنێت</span><small>ئەم ڕێگایە پاشەکەوت بکە</small></button>
            )}
            <button className="kw-setting" onClick={() => setSheet('saved')}><span><Download size={19} /> ڕێگا پاشەکەوتکراوەکان</span><small>{savedRoutes.length ? `${savedRoutes.length} ڕێگا` : 'هیچ نییە'}</small></button>
            {NATIVE && <React.Suspense fallback={null}><OfflineMap native={NATIVE} flash={flash} nav={!!nav} onOldApp={openApkDownload} /></React.Suspense>}
            <button className="kw-setting" onClick={() => setSheet('voice')}><span><AudioLines size={19} /> دەنگی کوردی</span><small>{voiceInfo.ready}/{voiceInfo.total} ئامادەیە</small></button>
            <div className="kw-setting"><span>{soundMode === 'chime' ? <Bell size={19} /> : soundMode === 'off' ? <VolumeX size={19} /> : <Volume2 size={19} />} ڕێنمایی دەنگی</span>
              <div className="kw-seg kw-seg-4">{[['voice', 'قسە'], ['both', 'قسە و زەنگ'], ['chime', 'تەنها زەنگ'], ['off', 'بێدەنگ']].map(([k, l]) => <button key={k} className={soundMode === k ? 'on' : ''} aria-pressed={soundMode === k} onClick={() => setSoundMode(k)}>{l}</button>)}</div>
            </div>
            {KnAudio && (
              <div className="kw-setting kw-voice-out"><span><Waves size={19} /> دەنگ لە ئۆتۆمبێل (بلوتوس)</span>
                <div className={`kw-seg ${voiceOuts.length > 3 ? 'kw-seg-4' : ''}`}>{voiceOuts.map(([k, l]) => <button key={k} className={shownOut === k ? 'on' : ''} aria-pressed={shownOut === k} onClick={() => setVoiceOut(k)}>{l}</button>)}</div>
                <small>{(voiceOuts.find(([k]) => k === shownOut) || voiceOuts[0])[2]}</small>
                <button className="kw-voice-test" onClick={testVoice}><Volume2 size={17} /> تاقیکردنەوەی دەنگ</button>
              </div>
            )}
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
                <small className="kw-ver" dir="ltr" onClick={(e) => { e.preventDefault(); e.stopPropagation(); flash(`${NATIVE ? `app ${apkMine?.version || '?'} · ` : ''}web ${APP_VERSION}`); }}>{SHOWN_VERSION} · web {SHOWN_VERSION}</small>
              </div>
            </div>

          </aside>
        </div>
      )}

      {sheet === 'voice' && <VoiceStudio onClose={() => setSheet('menu')} flash={flash} />}

      <div className={`kw-attr ${attrVisible || sat ? '' : 'hide'}`} dir="ltr">© OpenStreetMap{sat ? ' · Imagery © Esri, Maxar' : ''}</div>

      {ptr > 0 && <div className={`kw-ptr ${ptr >= 85 ? 'ready' : ''}`} style={{ transform: `translate(-50%, ${ptr}px) rotate(${ptr * 3}deg)` }}><RefreshCw size={22} /></div>}

      {!addNoteSeen && !nav && sheet === 'home' && mode !== 'blind' && ( // v91: not over the blind mode's big buttons
        <div className="kw-news-bg">
          <div className="kw-news" role="dialog" aria-modal="true" tabIndex={-1} ref={dialogFocus}>
            <div className="kw-news-badge">📢 تکایە بیخوێنەرەوە</div>
            <h3>تەنها ئەوەی بە چاوی خۆت بینیوتە دایبنێ</h3>
            <p>هەرچییەک لە Kurd Nakhsha دایبنێیت، هەموو بەکارهێنەران دەیبینن و ئەپەکە لەسەر ڕێگا ئاگاداریان دەکاتەوە.</p>
            <ul>
              <li>📷 کامێرا، تاسە و خاڵی پشکنین تەنها ئەوکاتە دابنێ کە دڵنیایت لەوێیە.</li>
              <li>🚫 بە هەڵە، بۆ تاقیکردنەوە یان لە خۆتەوە هیچ شتێک دامەنێ.</li>
              <li>⚠️ شتی هەڵە زیان بە هەمووان دەگەیەنێت و ئەپەکە ناشرین دەکات.</li>
              <li>🗑 ئەگەر بە هەڵە شتێکت دانا، دەستی لێ بدە و «سڕینەوە بۆ هەمووان» هەڵبژێرە. بەڕێوەبەریش هەموو دانراوەکان دەپشکنێت و ئەوانەی هەڵەن دەیانسڕێتەوە.</li>
            </ul>
            <div className="kw-news-btns">
              <button className="kw-news-go" onClick={() => setAddNoteSeen(true)}>تێگەیشتم</button>
            </div>
          </div>
        </div>
      )}
      {addNoteSeen && newsSeen !== 'offline-1' && newsSeen !== 'v58' && !nav && sheet === 'home' && mode !== 'blind' && (!NATIVE || apkMine) && (
        <div className="kw-news-bg" onClick={() => setNewsSeen('offline-1')}>
          <div className="kw-news" role="dialog" aria-modal="true" tabIndex={-1} ref={dialogFocus} onClick={(e) => e.stopPropagation()}>
            <div className="kw-news-badge">✨ نوێ</div>
            <h3>ئێستا بێ ئینتەرنێتیش ڕێگات دەدۆزیتەوە</h3>
            <p>نەخشەی هەموو عێراق یەک جار دابەزێنە، ئیتر لە هەر شوێنێک بیت، تەنانەت بێ ئینتەرنێت و بێ هێڵ، Kurd Nakhsha لەگەڵتە:</p>
            <ul>
              <li>🗺️ نەخشەی تەواوی عێراق و هەرێمی کوردستان</li>
              <li>🧭 دۆزینەوەی ڕێگا و ڕێنمایی بە دەنگی کوردی</li>
              <li>🔎 گەڕان بۆ شوێنەکان بە کوردی، عەرەبی و ئینگلیزی</li>
              <li>💾 ڕێگا پاشەکەوتکراوەکانت هەمیشە ئامادەن</li>
            </ul>
            {NATIVE && !newsOldApp && <p className="kw-news-how">لە لیستەکەدا <b>«نەخشەی عێراق بۆ بێ ئینتەرنێت»</b> هەڵبژێرە. باشترە لەسەر وایفای دایبەزێنیت.</p>}
            {NATIVE && newsOldApp && <p className="kw-news-how">بۆ ئەم بەشە، سەرەتا ئەپەکە نوێ بکەرەوە.</p>}
            {!NATIVE && <p className="kw-news-how">ئەم بەشە لە ئەپی ئەندرۆیدی Kurd Nakhsha دایە.</p>}
            <div className="kw-news-btns">
              {NATIVE && !newsOldApp && <button className="kw-news-go" onClick={() => { setNewsSeen('offline-1'); openMenu(); }}>دابەزاندنی نەخشە</button>}
              {NATIVE && newsOldApp && <button className="kw-news-go" onClick={() => { setNewsSeen('offline-1'); openApkDownload(); }}>نوێکردنەوەی ئەپ</button>}
              {!NATIVE && <a className="kw-news-go" href="/download.html" onClick={() => setNewsSeen('offline-1')}>دابەزاندنی ئەپ</a>}
              <button className="kw-news-later" onClick={() => setNewsSeen('offline-1')}>دواتر</button>
            </div>
          </div>
        </div>
      )}
      {addNoteSeen && newsSeen === 'offline-1' && !nav && sheet === 'home' && mode !== 'blind' && (
        <div className="kw-news-bg" onClick={() => setNewsSeen('v58')}>
          <div className="kw-news" role="dialog" aria-modal="true" tabIndex={-1} ref={dialogFocus} onClick={(e) => e.stopPropagation()}>
            <div className="kw-news-badge">✨ نوێ</div>
            <h3>Kurd Nakhsha نوێ بووەوە</h3>
            <ul>
              <li>⭐ شوێنە دڵخوازەکانت لە سەرەوەی پەڕەکەن، بە یەک دەست لێدان ڕێگا دەدۆزیتەوە</li>
              <li>🛣️ تا ٣ ڕێگا پیشان دەدرێت، باشترینیان خۆکار هەڵدەبژێردرێت</li>
              <li>🚦 سنووری خێرایی ڕێگاکە دەبینیت و بە دەنگ پێت دەگوترێت</li>
              <li>🏙️ دوگمەی 3D نەخشەکە لار دەکات و بینای سێ ڕەهەندی پیشان دەدات</li>
            </ul>
            <div className="kw-news-btns">
              <button className="kw-news-go" onClick={() => { setNewsSeen('v58'); setView3d(true); }}>3D تاقی بکەرەوە</button>
              <button className="kw-news-later" onClick={() => setNewsSeen('v58')}>باشە</button>
            </div>
          </div>
        </div>
      )}
      {!nav && (apkOld || appUpdate.st.state === 'downloading') && <AppUpdateBar up={{ ...appUpdate, start: openApkDownload }} onClose={() => setApkSnooze(Date.now())} />}
      {toast && <div className={`kw-toast ${toast.kind}`} key={toast.t} {...(mode === 'blind' ? { 'aria-hidden': true } : { role: toast.kind === 'err' ? 'alert' : 'status', 'aria-live': toast.kind === 'err' ? 'assertive' : 'polite' })}>{toast.kind === 'err' ? <AlertTriangle size={17} /> : toast.kind === 'warn' ? <Route size={17} /> : <ThumbsUp size={17} />}{toast.text}</div>}
    </div>
  );
}

// v104: the trip's time in the bottom panel: big numbers with small units, so hours and minutes fit beside the round
// button (it used to cover the minutes); if it is still too wide, the minutes go to a second line
function TripTime({ sec }) {
  const mins = Math.max(1, Math.round(sec / 60)), h = Math.floor(mins / 60), m = mins % 60;
  return (
    <b className={h ? 'kw-dur long' : 'kw-dur'}>
      {h > 0 && <span>{h} <i>کاتژمێر</i></span>}{h > 0 && m > 0 && ' '}
      {(m > 0 || !h) && <span>{m} <i>خولەک</i></span>}
    </b>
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
  return <div className="kw-grab-btn" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-hidden="true"><span className="kw-grab" /></div>;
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

function FavTile({ emoji, label, sub, empty, onClick }) {
  return (
    <button className={`kw-fav ${empty ? 'empty' : ''}`} onClick={onClick}>
      <span className="kw-fav-ic">{emoji}</span>
      <b>{label}</b>
      {sub && <small>{sub}</small>}
    </button>
  );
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
