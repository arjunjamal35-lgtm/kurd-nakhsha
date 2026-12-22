import { allowed, tooMany } from './_guard.js';
// Server-side proxy for OpenStreetMap Overpass queries (avoids browser CORS/blocked servers, and Vercel caches answers).
const SERVERS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

export default async function handler(req, res) {
  if (!allowed(req)) return res.status(403).json({ error: 'forbidden' });
  const data = typeof req.query?.data === 'string' ? req.query.data : '';
  if (!data || data.length > 4000 || !data.startsWith('[out:json]')) return res.status(400).json({ error: 'bad query' });
  // v74: only the small queries the app itself sends (at most 25 s, no big downloads), and a limit per address,
  // so nobody can use this server for their own heavy Overpass work and get it blocked for everyone
  const tm = /\[timeout:(\d+)\]/.exec(data);
  if ((tm && +tm[1] > 25) || /\[maxsize:/i.test(data)) return res.status(400).json({ error: 'bad query' });
  if (tooMany(req, 120, 600e3)) return res.status(429).json({ error: 'too_many' });
  const deadline = Date.now() + 28000;
  for (const s of SERVERS) {
    const left = deadline - Date.now();
    if (left < 3000) break;
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), Math.min(20000, left));
      const r = await fetch(s, { method: 'POST', body: `data=${encodeURIComponent(data)}`, headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'KurdNakhsha/1.0' }, signal: ctrl.signal });
      if (!r.ok) { clearTimeout(t); continue; }
      const text = await r.text().finally(() => clearTimeout(t)); // v77: the time limit covers reading the answer too
      if (!text.trim().startsWith('{')) continue; // some servers answer errors as XML/HTML
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
      return res.status(200).send(text);
    } catch { /* next server */ }
  }
  return res.status(502).json({ error: 'all overpass servers failed' });
}
