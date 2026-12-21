import { allowed } from './_guard.js';
// Short Google Maps links (maps.app.goo.gl/…, goo.gl/maps/…) hide the coordinates behind redirects.
// This follows the redirects (Google hosts only) and returns the final long URL so the app can read the place.
// v46: only real Google addresses (google.com, google.iq, google.co.uk …), not e.g. google.com.example.net
const HOSTS = /^(maps\.app\.goo\.gl|goo\.gl|g\.co|(maps\.|www\.)?google\.(com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2}))$/i;

export default async function handler(req, res) {
  if (!allowed(req)) return res.status(403).json({ error: 'forbidden' });
  res.setHeader('Cache-Control', 'public, max-age=86400');
  let url;
  try { url = new URL(String(req.query.u || '')); } catch { return res.status(400).json({ error: 'bad url' }); }
  for (let i = 0; i < 6; i++) {
    if (url.protocol !== 'https:' || !HOSTS.test(url.hostname)) break;
    let r;
    // v74: at most 8 s for each step, so a Google page that hangs does not keep the function running
    try { r = await fetch(url.href, { redirect: 'manual', signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) KurdNakhsha' } }); } catch { break; }
    const next = r.headers.get('location');
    if (r.status >= 300 && r.status < 400 && next) { try { url = new URL(next, url); continue; } catch { break; } }
    // no more redirects: some pages carry the place only inside the HTML
    if (r.ok && !/[@!]-?\d+\.\d+/.test(url.href)) {
      let html = '';
      try { html = (await r.text()).slice(0, 400000); } catch { break; }
      const m = html.match(/@(-?\d{1,2}\.\d{3,}),(-?\d{1,3}\.\d{3,})/) || html.match(/!3d(-?\d{1,2}\.\d{3,})!4d(-?\d{1,3}\.\d{3,})/);
      if (m) return res.status(200).json({ url: url.href, lat: +m[1], lng: +m[2] });
    }
    break;
  }
  return res.status(200).json({ url: url.href });
}
