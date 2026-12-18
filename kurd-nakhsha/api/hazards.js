import { allowed } from './_guard.js';
// v46: every speed camera and speed bump in Iraq from OpenStreetMap, in one small list.
// Vercel keeps the answer for a day, so Overpass is asked about once a day for all users,
// instead of once for every phone and every map area.
const SERVERS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];
const BUMP_KINDS = 'bump|hump|table|cushion|yes|dip|speed_bump|speed_hump|rumble_strip';
const BOX = '29.0,38.7,37.4,48.8';
const QUERY = `[out:json][timeout:90];(node["highway"="speed_camera"](${BOX});node["traffic_calming"~"^(${BUMP_KINDS})$"](${BOX});way["traffic_calming"~"^(${BUMP_KINDS})$"](${BOX}););out center tags;`;

export default async function handler(req, res) {
  if (!allowed(req)) return res.status(403).json({ error: 'forbidden' });
  for (const s of SERVERS) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 55000);
      const r = await fetch(s, { method: 'POST', body: `data=${encodeURIComponent(QUERY)}`, headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'KurdNakhsha/1.0' }, signal: ctrl.signal });
      clearTimeout(t);
      if (!r.ok) continue;
      const d = await r.json();
      const items = [];
      for (const el of d.elements || []) {
        const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon;
        if (lat == null || lon == null) continue;
        const tags = el.tags || {};
        const camera = tags.highway === 'speed_camera';
        const x = { i: `o${el.type[0]}${el.id}`, t: camera ? 'c' : 'b', p: [+lat.toFixed(6), +lon.toFixed(6)] };
        const limit = parseInt(tags.maxspeed, 10);
        if (camera && limit > 0 && limit <= 140) x.l = limit;
        const dir = parseFloat(tags['camera:direction'] ?? tags.direction);
        if (camera && Number.isFinite(dir)) x.d = Math.round(((dir % 360) + 360) % 360);
        items.push(x);
      }
      if (!items.length) continue; // an empty answer is almost always a server problem
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
      return res.status(200).json({ at: Date.now(), items });
    } catch { /* next server */ }
  }
  return res.status(502).json({ error: 'all overpass servers failed' });
}
