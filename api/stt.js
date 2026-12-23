import { allowed, tooMany } from './_guard.js';
// Kurdish (Sorani) speech-to-text for the search microphone. Vercel serverless function.
// v86: two ways, set ONE environment variable on Vercel:
//   ELEVENLABS_API_KEY = an ElevenLabs API key (free account, no bank card) — used first when it is there
//   GOOGLE_STT_KEY     = the whole Google service-account JSON key (Chirp 2, ckb-IQ; needs Google billing)
// optional: ELEVENLABS_STT_MODEL (default scribe_v2)
import { createSign } from 'node:crypto';

const REGION = 'asia-southeast1';
const MAX_BYTES = 2 * 1024 * 1024;
let cached = { token: null, exp: 0 };

const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

async function accessToken(key) {
  if (cached.token && Date.now() < cached.exp - 60000) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64url(JSON.stringify({ iss: key.client_email, scope: 'https://www.googleapis.com/auth/cloud-platform', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const signer = createSign('RSA-SHA256');
  signer.update(`${head}.${claim}`);
  const jwt = `${head}.${claim}.${b64url(signer.sign(key.private_key))}`;
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${jwt}`,
  });
  const d = await r.json();
  if (!r.ok) throw new Error(`auth: ${d.error_description || d.error || r.status}`);
  cached = { token: d.access_token, exp: Date.now() + d.expires_in * 1000 };
  return cached.token;
}

async function readBody(req) {
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > MAX_BYTES) throw new Error('too_big'); chunks.push(c); }
  return Buffer.concat(chunks);
}

// v86: ElevenLabs Scribe. Kurdish is asked for by its code; if ElevenLabs refuses the code, the next one is tried.
async function elevenLabs(apiKey, audio, type) {
  const model = process.env.ELEVENLABS_STT_MODEL || 'scribe_v2';
  const ext = /mp4|m4a|aac/.test(type) ? 'm4a' : /ogg/.test(type) ? 'ogg' : /wav/.test(type) ? 'wav' : 'webm';
  let last = '';
  for (const lang of ['kur', 'ckb', '']) {
    const form = new FormData();
    form.append('model_id', model);
    if (lang) form.append('language_code', lang);
    form.append('tag_audio_events', 'false');
    form.append('file', new Blob([audio], { type: type || 'audio/webm' }), `search.${ext}`);
    const r = await fetch('https://api.elevenlabs.io/v1/speech-to-text', {
      method: 'POST', headers: { 'xi-api-key': apiKey }, body: form, signal: AbortSignal.timeout(25000),
    });
    const d = await r.json().catch(() => ({}));
    if (r.ok) return { text: String(d.text || '').trim(), lang: d.language_code || lang };
    const msg = typeof d.detail === 'string' ? d.detail : d.detail?.message || d.detail?.status || JSON.stringify(d.detail || d).slice(0, 200);
    last = `elevenlabs ${r.status}: ${msg}`;
    // only a refused request (400/422, most likely the language code) is worth another try;
    // a wrong key, no credits left or a busy server is not
    if (!(r.status === 400 || r.status === 422)) { const e = new Error(last); e.status = r.status; throw e; }
  }
  throw new Error(last);
}

export default async function handler(req, res) {
  if (!allowed(req)) return res.status(403).json({ error: 'forbidden' });
  res.setHeader('Cache-Control', 'no-store');
  let key;
  try { key = JSON.parse(process.env.GOOGLE_STT_KEY || ''); } catch { key = null; }
  // GET = "is voice search set up?" (the app hides the microphone when it is not)
  const eleven = String(process.env.ELEVENLABS_API_KEY || '').trim();
  const google = !!(key?.private_key && key?.client_email);
  if (req.method === 'GET') return res.status(200).json({ on: !!eleven || google, via: eleven ? 'elevenlabs' : google ? 'google' : '' });
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!eleven && !google) return res.status(501).json({ error: 'not_configured' });
  // v46: at most 30 voice searches per address per hour (each one costs money on Google)
  if (tooMany(req, 30, 3600e3)) return res.status(429).json({ error: 'too_many' });
  try {
    const audio = await readBody(req);
    if (audio.length < 1000) return res.status(400).json({ error: 'empty' });
    if (eleven) {
      try { return res.status(200).json(await elevenLabs(eleven, audio, String(req.headers['content-type'] || ''))); }
      catch (e) {
        const st = e.status === 402 || /quota|credit/i.test(e.message) ? 402 : e.status === 401 ? 401 : e.status === 429 ? 429 : 502;
        if (!google) return res.status(st).json({ error: e.message });
        // a Google key too: try it
      }
    }
    const token = await accessToken(key);
    const project = key.project_id;
    const url = `https://${REGION}-speech.googleapis.com/v2/projects/${project}/locations/${REGION}/recognizers/_:recognize`;
    const r = await fetch(url, {
      method: 'POST',
      signal: AbortSignal.timeout(25000), // v74: never wait for Google for ever
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ config: { autoDecodingConfig: {}, languageCodes: ['ckb-IQ'], model: 'chirp_2' }, content: audio.toString('base64') }),
    });
    const d = await r.json();
    if (!r.ok) return res.status(502).json({ error: d.error?.message || `google ${r.status}` });
    const text = (d.results || []).map((x) => x.alternatives?.[0]?.transcript || '').join(' ').trim();
    return res.status(200).json({ text });
  } catch (e) {
    return res.status(e.message === 'too_big' ? 413 : 500).json({ error: e.message });
  }
}
