// Only answer requests that come from this app's own website.
const OK = [/^https:\/\/kurdwaze-barzan(-[a-z0-9-]+)?\.vercel\.app$/, /^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/];
const origin = (req) => req.headers.origin || (req.headers.referer || '').replace(/^(https?:\/\/[^/]+).*$/, '$1');
// v46: a request with no Origin/Referer is only accepted for reading (GET), never for work that costs money (POST)
export function allowed(req) {
  const from = origin(req);
  if (!from) return req.method === 'GET' || req.method === 'HEAD';
  return OK.some((r) => r.test(from));
}

// v46: a small per-address limit (per server instance), so one phone or script can't run up a bill
const hits = new Map();
export function tooMany(req, max, windowMs) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '?').split(',')[0].trim();
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > windowMs) hits.delete(k);
  return list.length > max;
}
