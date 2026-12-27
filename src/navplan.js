// v54: everything said on a trip, worked out ahead of time, for the Android side of the app (KnNav).
// When the screen is locked, Android may pause the map page; KnNav then speaks these prompts itself from
// the phone's GPS. The rules are the same as the page's own (main.jsx, "progress, voice, off-route, arrival").
import { CAM_FAR, CAM_NEAR, CAM_ONCE } from './alertgeo.js';
import { snapToLine, pointAlong, bearing, nearBetween } from './geo.js';

// the place of the turn, as the page keys what it has already said
// v97: and the side it is reached from. After a missed turn and a U-turn the same junction comes again from the other side
// with another turn, which counted as already said: the driver heard nothing there
export const stepKey = (route, st, i) => (st.maneuver?.location ? `${st.maneuver.location[0].toFixed(4)},${st.maneuver.location[1].toFixed(4)}${sideOf(route, st)}` : `${route.id}-${i}`);
function sideOf(route, st) {
  if (!route.coords || !(st.along > 4)) return '';
  const h = bearing(pointAlong(route.coords, route.cum, Math.max(0, st.along - 15)).p, pointAlong(route.coords, route.cum, st.along - 2).p);
  return `/${Math.round(h / 90) % 4}`;
}

const CHIME_OF = (type) => (type === 'camera' ? 'camera' : type === 'bump' ? 'bump' : 'default');

/**
 * route: { id, mode, coords [[lat,lng]], cum, distance, steps:[{along, maneuver}] }
 * opts: { cfg (MODES[mode]), ladder (distances usable now), distKey, maneuverKeys, said (ids already said),
 *         along (where the car is now), reports (live reports), alerted (ids already warned about) }
 * Returns { prompts, hazards }, each item { id, at, until?, keys, covers?, chime? }.
 */
export function buildNavPlan(route, { cfg, ladder, distKey, maneuverKeys, said = {}, along = 0, reports = [], alerted = {}, blind = null }) {
  const prompts = [];
  const steps = route.steps || [];
  const car = route.mode === 'car';
  // v82: blind: { nearLead, okEvery } — the «نابینا» mode's own words, plus "you are on the right path" and crossings
  const add = (p) => { if (!said[p.id] && p.at + (p.until ?? 60) >= along) prompts.push(p); };
  for (let i = 1; i < steps.length; i++) {
    const next = steps[i];
    const key = stepKey(route, next, i);
    if (next.maneuver?.type === 'arrive') { // one calm prompt near the end; "you have arrived" is said on arrival
      const lead = blind ? blind.nearLead : car ? 400 : 80;
      add({ id: key + 'a', at: Math.max(0, next.along - lead), until: Math.min(lead, next.along), keys: [blind ? 'b_near' : 'arrive_soon'] });
      continue;
    }
    // the page picks "after N metres" once, when this turn becomes the next one (just after the turn before)
    const before = i === 1 ? 0 : steps[i - 1].along + 5;
    const seg = next.along - before;
    const t = ladder.find((x) => x <= seg + 15) || 0;
    const near = cfg.near;
    const after = steps[i + 1];
    const chain = after && after.maneuver?.type !== 'arrive' && after.along - next.along < (blind ? 40 : 200);
    // first prompt: "after 300 m, turn left" (only while still more than 1.6 × near from the turn)
    if (t && t + 12 > near * 1.6) {
      add({ id: key + 'f', at: next.along - (t + 12), until: t + 12 - near * 1.6, keys: [distKey(t), ...maneuverKeys(next)], covers: t <= 150 && route.mode === 'car' ? [key + 'n'] : [] });
    }
    // at the turn: "turn left" (…"then turn right" when the next turn follows within 200 m)
    add({
      id: key + 'n', at: next.along - near, until: near - 5,
      keys: [...maneuverKeys(next), ...(chain ? ['then', ...maneuverKeys(after)] : [])],
      covers: chain ? [stepKey(route, after, i + 1) + 'f'] : [],
    });
  }
  // (the first turn may already be said when the trip started: it is then in `said`)
  if (blind) {
    // the same ids the page uses (main.jsx, blindTick), so nothing is said twice when the screen is locked or opened
    const total = route.distance ?? route.cum[route.cum.length - 1];
    const turns = steps.slice(1).map((st) => st.along);
    for (let k = 1; k * blind.okEvery < total - 30; k++) {
      const a = k * blind.okEvery;
      if (turns.some((t) => Math.abs(t - a) < 30) || (route.junctions || []).some((j) => Math.abs(j - a) < 20) || (route.crossings || []).some((c) => Math.abs(c.at - a) < 20)) continue;
      add({ id: `ok:${k}`, at: a, until: 25, keys: ['on_path'] });
    }
    // v89: pedestrian crossings and traffic lights (said instead of a crossing road at the same spot)
    const xs = route.crossings || [];
    for (const c of xs) add({ id: `x:${c.at}`, at: Math.max(0, c.at - 15), until: 12, keys: [c.kind === 'signals' ? 'b_signals' : 'b_crossing'] });
    for (const j of route.junctions || []) if (!xs.some((c) => Math.abs(c.at - j) < 15)) add({ id: `j:${j}`, at: Math.max(0, j - 15), until: 12, keys: ['junction'] });
  }
  const hazards = [];
  let lastBump = -1e9;
  const seen = new Set();
  // v74: only reports within about 1 km of the route are measured exactly. Measuring thousands of cameras and bumps
  // from all of Iraq against a long route froze the page for a moment every 10 seconds.
  const near = routeCells(route);
  for (const rep of reports) {
    if (!rep || !rep.pos || !near.has(cellOf(rep.pos[0], rep.pos[1]))) continue;
    const cam = rep.type === 'camera';
    passesOf(route, rep).forEach((at, k) => {
      const rid = k ? `${rep.id}~${k}` : String(rep.id); // ~1: the second time the route passes it (there and back)
      if (at <= along || alerted[cam ? `${rid}n` : rid]) return;
      const id = 'h:' + rid;
      if (seen.has(id)) return;
      seen.add(id);
      if (cam) { // v100: 500 m before (a prompt, so also the installed app 1.21 says it there), and again 200 m before (1.21: 300 m)
        const limit = rep.limit > 0 ? { limit: rep.limit } : {};
        if (!alerted[rid] && at - CAM_ONCE >= along) prompts.push({ id, at: Math.max(0, at - CAM_FAR), until: Math.min(CAM_FAR, at) - CAM_ONCE, keys: ['alert_camera'], chime: 'camera', ...limit });
        hazards.push({ id: `${id}n`, at, lead: CAM_NEAR, keys: ['alert_camera'], chime: 'camera', type: 'camera', ...limit });
        return;
      }
      hazards.push({ id, at, keys: [`alert_${rep.type}`], chime: CHIME_OF(rep.type), type: rep.type });
    });
  }
  hazards.sort((a, b) => a.at - b.at);
  // several bumps in a row: one bell is enough (as the page does)
  const out = [];
  for (const h of hazards) {
    if (h.type === 'bump') { if (h.at - lastBump < 250) continue; lastBump = h.at; }
    delete h.type;
    out.push(h);
  }
  return { prompts, hazards: out };
}

// v105: how far along the route a report is, every time the route passes it (a road driven there and back passes a camera
// twice, and the second time was left out). Worked out once for each route and report: the list is asked every 10 s.
const passCache = new WeakMap();
function passesOf(route, rep) {
  let m = passCache.get(route);
  if (!m) { m = new Map(); passCache.set(route, m); }
  const key = `${rep.type}|${rep.pos[0]},${rep.pos[1]}`;
  let out = m.get(key);
  if (out) return out;
  const tol = rep.type === 'camera' || rep.type === 'bump' ? 22 : 35; // v92: a camera or bump 22 m from the route is on another road
  const { coords, cum } = route, total = cum[cum.length - 1];
  const rs = snapToLine(rep.pos, coords, cum, 0);
  out = [];
  if (rs.dist < tol) {
    out.push(rs.along);
    const ok = (q) => { if (q && q.dist < tol) out.push(q.along); };
    if (rs.along > 60) ok(nearBetween(rep.pos, coords, cum, 0, rs.along - 60));
    if (rs.along < total - 60) ok(nearBetween(rep.pos, coords, cum, rs.along + 60, total));
    out = out.sort((x, y) => x - y).slice(0, 2);
  }
  m.set(key, out);
  return out;
}

const CELL = 0.01; // about 1.1 km
const cellOf = (lat, lng) => `${Math.floor(lat / CELL)},${Math.floor(lng / CELL)}`;
const cellsCache = new WeakMap();
// every ~1 km square the route passes through, and the squares around them
function routeCells(route) {
  let s = cellsCache.get(route);
  if (s) return s;
  s = new Set();
  const c = route.coords;
  const add = (lat, lng) => { const i = Math.floor(lat / CELL), j = Math.floor(lng / CELL); for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) s.add(`${i + x},${j + y}`); };
  for (let k = 0; k < c.length; k++) {
    add(c[k][0], c[k][1]);
    if (k + 1 < c.length) { // a long straight piece: also the squares in between
      const n = Math.min(200, Math.floor(Math.max(Math.abs(c[k + 1][0] - c[k][0]), Math.abs(c[k + 1][1] - c[k][1])) / CELL));
      for (let t = 1; t <= n; t++) add(c[k][0] + ((c[k + 1][0] - c[k][0]) * t) / (n + 1), c[k][1] + ((c[k + 1][1] - c[k][1]) * t) / (n + 1));
    }
  }
  cellsCache.set(route, s);
  return s;
}

/** Ids KnNav said while the page was hidden, put back where the page keeps them. */
export function markSpoken(ids, spoken, alerted) {
  for (const id of ids || []) {
    if (typeof id !== 'string') continue;
    if (id.startsWith('h:')) alerted[id.slice(2)] = 1;
    else spoken[id] = 1;
  }
}

/**
 * v66: the speed limits of the roads ahead on the route, as [[from, to, km/h], …] (metres along the route),
 * for KnNav, so "speed limit 60" and "you are too fast" are also said with the phone locked.
 * waysNear(p) gives the roads with a known limit around a point (only the squares the page has fetched;
 * where it gives none the limit is unknown and nothing is said). Same choice as the page's own: the closest
 * road within 22 m, a road crossing the route counts as farther away, and the limit for the car's direction.
 */
export function routeLimits(route, along, waysNear, { ahead = 25000, step = 50 } = {}) {
  const out = [];
  const end = Math.min(route.distance ?? route.cum[route.cum.length - 1], along + ahead);
  let cur = null;
  for (let a = Math.max(0, along); a <= end; a += step) {
    const p = pointAlong(route.coords, route.cum, a).p;
    const q = pointAlong(route.coords, route.cum, Math.min(end + 30, a + 20)).p;
    const h = bearing(p, q);
    let best = null;
    for (const w of waysNear(p)) {
      if (!w.bb) { let s = 90, n = -90, west = 180, e = -180; for (const c of w.coords) { if (c[0] < s) s = c[0]; if (c[0] > n) n = c[0]; if (c[1] < west) west = c[1]; if (c[1] > e) e = c[1]; } w.bb = [s - 0.0003, n + 0.0003, west - 0.0004, e + 0.0004]; }
      if (p[0] < w.bb[0] || p[0] > w.bb[1] || p[1] < w.bb[2] || p[1] > w.bb[3]) continue;
      const sn = snapToLine(p, w.coords, w.cum);
      if (sn.dist > 22) continue;
      const i = Math.min(sn.index, w.coords.length - 2);
      const segB = w.coords.length > 1 ? bearing(w.coords[i], w.coords[i + 1]) : h;
      const diff = Math.abs(((segB - h + 540) % 360) - 180);
      const score = sn.dist + (diff < 35 || diff > 145 ? 0 : 15);
      const limit = (diff < 90 ? w.fwd : w.bwd) || w.limit;
      if (!best || score < best.score) best = { score, limit };
    }
    const v = best?.limit || 0;
    if (cur && cur[2] === v) cur[1] = a + step;
    else { if (cur && cur[2]) out.push(cur); cur = [a, a + step, v]; }
  }
  if (cur && cur[2]) out.push(cur);
  return out.map(([f, t, v]) => [Math.round(f), Math.round(t), v]);
}
