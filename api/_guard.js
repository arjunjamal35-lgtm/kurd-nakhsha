// Only answer requests that come from this app's own website.
const OK = [/^https:\/\/kurdwaze-barzan(-[a-z0-9-]+)?\.vercel\.app$/, /^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/];
export function allowed(req) {
  const from = req.headers.origin || (req.headers.referer || '').replace(/^(https?:\/\/[^/]+).*$/, '$1');
  return !from || OK.some((r) => r.test(from)); // no origin = same-site navigation or server check
}
