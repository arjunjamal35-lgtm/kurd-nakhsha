// Geometry + formatting helpers (no dependencies)
const R = 6371000;
const toRad = (d) => (d * Math.PI) / 180;
const toDeg = (r) => (r * 180) / Math.PI;

export function haversine(a, b) {
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function bearing(a, b) {
  const y = Math.sin(toRad(b[1] - a[1])) * Math.cos(toRad(b[0]));
  const x = Math.cos(toRad(a[0])) * Math.sin(toRad(b[0])) - Math.sin(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.cos(toRad(b[1] - a[1]));
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

// Local equirectangular projection around a point, in metres
function project(p, ref) {
  const k = Math.cos(toRad(ref[0]));
  return [toRad(p[1] - ref[1]) * R * k, toRad(p[0] - ref[0]) * R];
}

// Cumulative distance for each vertex of a polyline
export function cumulative(coords) {
  const out = [0];
  for (let i = 1; i < coords.length; i++) out.push(out[i - 1] + haversine(coords[i - 1], coords[i]));
  return out;
}

// Snap a point onto a polyline. Returns {dist (m off route), along (m from start), index}
export function snapToLine(p, coords, cum, hint = 0) {
  let best = { dist: Infinity, along: 0, index: 0 };
  if (!coords || coords.length < 2) return best;
  // search a window around the hint first, then the whole line if needed
  const scan = (from, to) => {
    for (let i = Math.max(0, from); i < Math.min(coords.length - 1, to); i++) {
      const a = project(coords[i], p), b = project(coords[i + 1], p);
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const len2 = dx * dx + dy * dy;
      let t = len2 ? -(a[0] * dx + a[1] * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const x = a[0] + t * dx, y = a[1] + t * dy;
      const d = Math.hypot(x, y);
      if (d < best.dist) best = { dist: d, along: cum[i] + t * (cum[i + 1] - cum[i]), index: i };
    }
  };
  scan(hint - 30, hint + 300);
  if (best.dist > 80) scan(0, coords.length);
  return best;
}

// v97: the same during a trip that already came to `along`. On a road driven there and back (a stop in a dead-end road, a
// U-turn) both directions lie on the same line, and the closest place alone could be on the wrong one: the trip stood still
// and the next turns were never said, or it jumped ahead at the junction. So:
// - the place found is behind where the trip already was: the way back is looked for, the same line a little farther on
//   (about as far past the turning point as the car has come back from it);
// - the place found is far ahead: a place just as close where the trip is now wins.
// On any other road there is no second place this close to the car, and the answer is the same as before.
export function snapOnTrip(p, coords, cum, hint = 0, along = 0) {
  const s = snapToLine(p, coords, cum, hint);
  if (!coords || coords.length < 2) return s;
  const back = along - s.along;
  const o = back > 20 ? nearBetween(p, coords, cum, along - 30, along + back * 1.2 + 100) : back < -60 ? nearBetween(p, coords, cum, along - 20, along + 60) : null;
  return o && o.dist <= s.dist + 12 ? { ...o, dist: s.dist } : s;
}
// the closest place on the line between two distances along it, or null
export function nearBetween(p, coords, cum, from, to) {
  let lo = 0, hi = coords.length - 2; // the piece that holds `from`
  while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid + 1] >= from) hi = mid; else lo = mid + 1; }
  let best = null;
  for (let i = lo; i < coords.length - 1 && cum[i] <= to; i++) {
    const a = project(coords[i], p), b = project(coords[i + 1], p);
    const dx = b[0] - a[0], dy = b[1] - a[1], len = cum[i + 1] - cum[i], len2 = dx * dx + dy * dy;
    let t = len2 ? -(a[0] * dx + a[1] * dy) / len2 : 0;
    // only the part of this piece that lies between the two distances
    t = Math.max(len ? Math.max(0, (from - cum[i]) / len) : 0, Math.min(len ? Math.min(1, (to - cum[i]) / len) : 1, t));
    const d = Math.hypot(a[0] + t * dx, a[1] + t * dy);
    if (!best || d < best.dist) best = { dist: d, along: cum[i] + t * len, index: i };
  }
  return best;
}

// Point at a given distance along a polyline (used by demo drive)
export function pointAlong(coords, cum, d) {
  if (d <= 0) return { p: coords[0], i: 0 };
  // v63: binary search (a long route has thousands of points and this runs many times a second)
  if (!(cum[cum.length - 1] >= d)) return { p: coords[coords.length - 1], i: coords.length - 2 };
  let lo = 1, hi = cum.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] >= d) hi = mid; else lo = mid + 1; }
  const i = lo;
  const seg = cum[i] - cum[i - 1] || 1;
  const t = (d - cum[i - 1]) / seg;
  return { p: [coords[i - 1][0] + t * (coords[i][0] - coords[i - 1][0]), coords[i - 1][1] + t * (coords[i][1] - coords[i - 1][1])], i: i - 1 };
}

export function fmtDist(m) {
  if (m == null || isNaN(m)) return '';
  if (Math.round(m / 10) * 10 < 1000) return `${Math.max(10, Math.round(m / 10) * 10)} م`; // v77: 995–999 m is «1.0 کم», not «1000 م»
  return `${(m / 1000).toFixed(m < 9950 ? 1 : 0)} کم`;
}

export function fmtDuration(sec) {
  const mins = Math.max(1, Math.round(sec / 60));
  if (mins < 60) return `${mins} خولەک`;
  const h = Math.floor(mins / 60), m = mins % 60;
  return m ? `${h} کاتژمێر ${m} خ` : `${h} کاتژمێر`;
}

// v63: one shared formatter (making a new one each time was slow on phones)
let clockFmt = null, clockKey = NaN, clockTxt = '';
export function fmtClock(date) {
  const k = Math.floor(+date / 60000); // the same minute: the same text
  if (k === clockKey) return clockTxt;
  try { clockFmt = clockFmt || new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }); clockTxt = clockFmt.format(date); } catch { clockTxt = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); }
  clockKey = k; return clockTxt;
}
