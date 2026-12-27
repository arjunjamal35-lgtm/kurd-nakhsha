// v92: is a report (camera, bump …) ahead of the car on the road it is driving, with no route?
// The car's path is followed forward: straight on, or along the bend it is driving (from how its heading changed over
// the last tens of metres). A camera or a speed bump must lie almost on that path (a few metres to the side, a little
// more the farther it is, for a point saved at the roadside). Cameras and bumps sit on one road, so a side street
// (کۆلان) next to that road, a parallel road, or a street that leads towards the road from the side stays quiet.
// The other reports (accident, police, closure …) cover a stretch of road and keep the wider old rule.
export const ROAD_POINT = new Set(['camera', 'bump']);

// d: metres to the report; sdiff: angle from the heading to the report, -180..180 (+ = to the right); last: d at the
// last fix (or null); kmh: speed; k: how much the car is turning (1/radius in 1/m, + = to the right, 0 = straight).
export function aheadOnRoad({ d, sdiff, last, kmh, type, k = 0 }, tr = null) {
  const diff = Math.abs(sdiff);
  const rad = (sdiff * Math.PI) / 180;
  const along = d * Math.cos(rad);
  const side = d * Math.sin(rad); // + = right of the heading line
  const nearing = last == null || d < last + 2;
  if (!ROAD_POINT.has(type)) {
    const cross = Math.abs(side);
    if (diff < 40 && along > 10 && cross < Math.max(60, along * 0.4) && nearing) return true;
    return diff < 65 && d < 300 && along > 10 && cross < 40 && last != null && d < last - 1;
  }
  // a speed camera matters when driving, not in a walking-pace side street
  const slow = (type === 'camera' && kmh < 20) || (type === 'bump' && kmh < 10);
  if (slow || along <= 10 || !nearing || diff >= 45) { if (tr) tr.offs = []; return false; }
  // how far the report is from the path the car follows (a bend bends the path by along² · k / 2; farther than
  // 120 m a bend is too uncertain to follow)
  const kk = Math.max(-1 / 60, Math.min(1 / 60, k || 0));
  const a = Math.min(along, 120);
  const off = Math.abs(side - (a * a * kk) / 2);
  const tol = 13 + Math.min(along, 200) * 0.03;
  if (!tr) return off < tol;
  // the middle of the last 4 fixes, so one wobbly GPS fix neither warns nor hides a camera; farther than 200 m a small
  // error in the heading moves the camera many metres to the side, so there all of the last 4 must agree
  tr.offs = [...(tr.offs || []), off].slice(-4);
  if (along > 200) return tr.offs.length >= 4 && tr.offs.every((x) => x < tol);
  if (tr.offs.length < 3) return false;
  const m = [...tr.offs].sort((x, y) => x - y)[Math.floor(tr.offs.length / 2)];
  return m < tol;
}
// how far ahead a camera or bump is announced without a route: about 10 s before it, at least 150 m (the old 16 s and
// 300 m reached side streets often: farther away a small GPS error moves the camera many metres to the side)
export const roadPointDist = (kmh) => Math.max(150, Math.min(600, (kmh / 3.6) * 10));
// v100: a speed camera is said twice: 500 m before it, and again 200 m before it. When it is first noticed closer than
// CAM_ONCE, one warning is enough (two would follow each other at once).
export const CAM_FAR = 500, CAM_NEAR = 200, CAM_ONCE = 280;
// v105: a report already passed: this many metres closer again = we are coming back; its warnings are said again when we
// had been farther than BACK_AGAIN from it (a road that only bends near it does not repeat them)
export const BACK_BY = 40, BACK_AGAIN = 250;
// Without a route, farther away than the old distance a small error in the heading moves the camera many metres to the
// side, so there the heading comes from a longer piece of the car's path (150 m), and only when that piece is straight.
// On a bend it is null: the camera is then said when it is nearer.
export function straightHeading(track) {
  if (!track || track.length < 4) return null;
  const n = track.length - 1, now = track[n];
  let i = n - 1;
  while (i >= 0 && now.s - track[i].s < 150) i--;
  if (i < 0 || now.s - track[i].s > 320) return null;
  const from = track[i].p, h = brg(from, now.p);
  // v105: standing at a light, the GPS wobbles and adds metres that were not driven: 150 m must really lie between the two
  if (Math.hypot((now.p[1] - from[1]) * 111320 * Math.cos(from[0] * RAD), (now.p[0] - from[0]) * 110540) < 120) return null;
  const kx = 111320 * Math.cos(from[0] * RAD), ky = 110540, sin = Math.sin(h * RAD), cos = Math.cos(h * RAD);
  for (let j = i + 1; j < n; j++) {
    const x = (track[j].p[1] - from[1]) * kx, y = (track[j].p[0] - from[0]) * ky;
    if (Math.abs(x * cos - y * sin) > 7) return null;
  }
  return h;
}
export const camCloseDist = (kmh) => Math.max(CAM_NEAR, roadPointDist(kmh));
// a camera or bump this far from the route line belongs to another road (side street, parallel road)
export const ROUTE_TOL = (type) => (ROAD_POINT.has(type) ? 22 : 35);

// the car's heading and turning from its own recent path [{ p: [lat, lng], s: metres driven so far }]: two chords of
// about 60 m (now and the 60 m before), which is steadier than one GPS heading, and on a bend says how sharp it is.
// Returns null when the path is too short (then the GPS heading is used, going straight).
const R = 6371000, RAD = Math.PI / 180;
const brg = (a, b) => { const y = Math.sin((b[1] - a[1]) * RAD) * Math.cos(b[0] * RAD); const x = Math.cos(a[0] * RAD) * Math.sin(b[0] * RAD) - Math.sin(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.cos((b[1] - a[1]) * RAD); return (Math.atan2(y, x) / RAD + 360) % 360; };
export function pathState(track) {
  if (!track || track.length < 3) return null;
  const now = track[track.length - 1];
  let i40 = -1, i80 = -1;
  for (let i = track.length - 2; i >= 0; i--) {
    const ds = now.s - track[i].s;
    if (i40 < 0 && ds >= 60) i40 = i;
    if (i40 >= 0 && track[i40].s - track[i].s >= 60) { i80 = i; break; }
  }
  if (i40 < 0 || now.s - track[i40].s > 200) return null;
  const b2 = brg(track[i40].p, now.p);
  if (i80 < 0 || track[i40].s - track[i80].s > 200) return { h: b2, k: 0 };
  const b1 = brg(track[i80].p, track[i40].p);
  const dh = ((b2 - b1 + 540) % 360) - 180;
  const len = (now.s - track[i80].s) / 2;
  // a turn at a junction is not a bend that goes on: follow the road the car has just turned onto, from the latest fixes
  if (Math.abs(dh) > 40) { const j = track.findIndex((t) => now.s - t.s <= 30); return j >= 0 && j < track.length - 1 ? { h: brg(track[j].p, now.p), k: 0 } : { h: b2, k: 0 }; }
  // a gentle turn of under 10° over 60 m is followed by the heading alone, not as a bend: GPS wobble looks like that too
  return { h: (b2 + dh / 2 + 360) % 360, k: Math.abs(dh) < 10 ? 0 : (dh * RAD) / len };
}
