import { allowed, tooMany } from './_guard.js';
// v96: the Kurdish voice of the blind mode («نابینا»), made on this server: the open voice model "Homam Kurdish Voice"
// by Ayoob Nazi (CC BY-SA 4.0, https://github.com/homam931/kurdish-asr-models), run here with onnxruntime-node.
// Nothing is sent to any other company. GET /api/kv?t=<short Sorani text>&v=<voice number> answers a WAV file
// (22050 Hz, 16 bit). The same text always gives the same sound, so Vercel's CDN and the phone keep each answer.
// The model is read once per server instance from this site's own /kv/1/voice.onnx (put there by the build),
// or from its GitHub release, and checked by its sha256.
import ort from 'onnxruntime-node';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import '../public/kv/1/norm.js';

const SIZE = 61545996, SHA = 'bd5f13a7b81d5fe9dce784103410d7f5bce1c4f67c1be41ef244fc25b9927da3';
const RELEASE = 'https://github.com/homam931/kurdish-asr-models/releases/download/Kurdish_TTS_v2/Homam-ckb-kmr-tts-v2-clean.fp16.onnx';
const TMP = '/tmp/kn-voice-v1.onnx';
const VOICES = { 0: 1, 9: 1.12, 10: 1, 11: 1 }; // voice number -> pitch (the same as the app's kuvoice.js)
const MAX_LEN = 120;
let session = null;

async function modelBytes(host) {
  if (existsSync(TMP) && statSync(TMP).size === SIZE) return readFileSync(TMP);
  for (const url of [host ? `https://${host}/kv/1/voice.onnx` : null, RELEASE].filter(Boolean)) {
    try {
      const r = await fetch(url);
      if (!r.ok) continue;
      const b = Buffer.from(await r.arrayBuffer());
      if (b.length !== SIZE || createHash('sha256').update(b).digest('hex') !== SHA) continue;
      try { writeFileSync(TMP, b); } catch { /* no room: keep it in memory only */ }
      return b;
    } catch { /* try the next */ }
  }
  throw new Error('model');
}
function load(host) {
  return session ||= (async () => ort.InferenceSession.create(await modelBytes(host), { intraOpNumThreads: 2, interOpNumThreads: 1 }))()
    .catch((e) => { session = null; throw e; });
}
// the same sound shaping as public/kv/1/worker.js (so a piece made here and one made on the phone are alike)
function retune(a, k) {
  if (Math.abs(k - 1) < 0.005) return a;
  const c = Math.min(1, 1 / k) * 0.96, R = 12, out = new Float32Array(a.length / k | 0);
  for (let i = 0; i < out.length; i++) {
    const x = i * k, m = Math.floor(x); let v = 0;
    for (let j = Math.max(0, m - R + 1), e = Math.min(a.length - 1, m + R); j <= e; j++) { const d = x - j, t = Math.PI * d * c; v += a[j] * (Math.abs(t) < 1e-6 ? c : c * Math.sin(t) / t) * (0.5 + 0.5 * Math.cos(Math.PI * d / (R + 1))); }
    out[i] = v;
  }
  return out;
}
function trim(a) {
  let i = 0, j = a.length - 1, peak = 0;
  while (i < j && Math.abs(a[i]) < 0.012) i++;
  while (j > i && Math.abs(a[j]) < 0.012) j--;
  const out = a.slice(Math.max(0, i - 600), Math.min(a.length, j + 900));
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  const g = peak ? Math.min(3, 0.89 / peak) : 1, f = Math.min(300, out.length >> 1);
  for (let k = 0; k < out.length; k++) out[k] *= g;
  for (let k = 0; k < f; k++) { out[k] *= k / f; out[out.length - 1 - k] *= k / f; }
  return out;
}
function wav(f) {
  const n = f.length, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(22050, 24); b.writeUInt32LE(44100, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, f[i])) * 32767), 44 + i * 2);
  return b;
}
export async function speak(text, voice, host) {
  const s = await load(host);
  const ids = globalThis.Norm.ids(globalThis.Norm.clean(text) + '.');
  const tone = VOICES[voice] ?? 1;
  const r = await s.run({
    input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.of(BigInt(ids.length)), [1]),
    scales: new ort.Tensor('float32', Float32Array.of(0.65, tone / 1.05, 0.8), [3]),
    sid: new ort.Tensor('int64', BigInt64Array.of(BigInt(voice)), [1]),
  });
  return wav(trim(retune(new Float32Array(r.output.data), tone)));
}

export default async function handler(req, res) {
  if (!allowed(req)) return res.status(403).json({ error: 'forbidden' });
  if (req.method !== 'GET') return res.status(405).json({ error: 'GET only' });
  const q = new URL(req.url, 'http://x').searchParams;
  const text = String(q.get('t') || '').trim();
  const voice = Number(q.get('v') || 0);
  if (!text || text.length > MAX_LEN || !/[ء-ۿ]/.test(text) || !(voice in VOICES)) { res.setHeader('Cache-Control', 'no-store'); return res.status(400).json({ error: 'bad text' }); }
  // a phone asks once per new piece of text (the CDN answers repeats): 600 an hour per address is plenty
  if (tooMany(req, 600, 3600e3)) { res.setHeader('Cache-Control', 'no-store'); return res.status(429).json({ error: 'too_many' }); }
  try {
    const t0 = Date.now();
    const b = await speak(text, voice, req.headers.host);
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable');
    res.setHeader('X-Made-Ms', String(Date.now() - t0));
    return res.status(200).send(b);
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({ error: String(e.message || e) });
  }
}
