import { allowed, tooMany } from './_guard.js';
// Place search through our own server, used when a phone cannot reach the search servers directly
// (blocked by the internet provider, slow, or temporarily refusing too many requests). Answers are cached.
const TARGETS = {
  photon: 'https://photon.komoot.io/api/',
  nominatim: 'https://nominatim.openstreetmap.org/search',
};

export default async function handler(req, res) {
  if (!allowed(req)) return res.status(403).json({ error: 'forbidden' });
  const base = TARGETS[req.query.s];
  if (!base) return res.status(400).json({ error: 'bad source' });
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(req.query)) if (k !== 's' && typeof v === 'string' && v.length < 400) params.set(k, v);
  if (!params.get('q') || params.get('q').length > 200) return res.status(400).json({ error: 'bad query' });
  if (tooMany(req, 300, 600e3)) return res.status(429).json({ error: 'too_many' }); // v74: a limit per address
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 9000);
    const r = await fetch(`${base}?${params}`, { signal: ctrl.signal, headers: { 'User-Agent': 'KurdNakhsha/1.0 (https://kurdwaze-barzan.vercel.app)', 'Accept-Language': 'ckb,ar,en' } });
    clearTimeout(t);
    if (!r.ok) return res.status(502).json({ error: `upstream ${r.status}` });
    const body = await r.text();
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
    return res.status(200).send(body);
  } catch {
    return res.status(504).json({ error: 'timeout' });
  }
}
