/* v94: the Kurdish voice for the blind mode (Kurd Nakhsha). It runs on the phone itself, on one thread.
   The voice model is "Homam Kurdish Voice" by Ayoob Nazi, CC BY-SA 4.0 (https://github.com/homam931/kurdish-asr-models).
   The speaking code comes from the dengi-kurdi app. The page downloads the model in pieces into the cache
   "kn-kv-model"; this worker puts the pieces together, checks them and makes sound for short pieces of text. */
importScripts('/kv/1/norm.js', '/kv/1/ort/ort.wasm.min.js');
const MODEL = '/kv/1/voice.onnx', SIZE = 61545996, CHUNK = 4194304;
const SHA = 'bd5f13a7b81d5fe9dce784103410d7f5bce1c4f67c1be41ef244fc25b9927da3';
ort.env.wasm.wasmPaths = '/kv/1/ort/';
ort.env.wasm.numThreads = 1; // the map page is not "cross-origin isolated" (that would stop the map tiles), so one thread
let ready = null;

async function bytes(check) {
  const c = await caches.open('kn-kv-model');
  const buf = new Uint8Array(SIZE);
  for (let i = 0, a = 0; a < SIZE; i++, a += CHUNK) {
    const r = await c.match(`${MODEL}?part=${i}`);
    if (!r) throw new Error('missing');
    const b = new Uint8Array(await r.arrayBuffer());
    if (b.length !== Math.min(CHUNK, SIZE - a)) throw new Error('missing');
    buf.set(b, a);
  }
  if (check) {
    const h = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf)), (x) => x.toString(16).padStart(2, '0')).join('');
    if (h !== SHA) throw new Error('bad');
  }
  return buf;
}
function load(check) {
  return ready ||= (async () => {
    const b = await bytes(check);
    return ort.InferenceSession.create(b, { executionProviders: ['wasm'] });
  })().catch((e) => { ready = null; throw e; });
}
async function speak(s, text, o) {
  const ids = Norm.ids(text);
  if (ids.length < 3) return new Float32Array(0);
  const r = await s.run({
    input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.of(BigInt(ids.length)), [1]),
    scales: new ort.Tensor('float32', Float32Array.of(0.65, o.tone / o.speed, 0.8), [3]),
    sid: new ort.Tensor('int64', BigInt64Array.of(BigInt(o.voice)), [1]),
  });
  return trim(retune(new Float32Array(r.output.data), o.tone));
}
function retune(a, k) { // k > 1 gives a lighter, higher voice; the pace was already corrected in speak()
  if (Math.abs(k - 1) < 0.005) return a;
  const c = Math.min(1, 1 / k) * 0.96, R = 12, out = new Float32Array(a.length / k | 0);
  for (let i = 0; i < out.length; i++) {
    const x = i * k, m = Math.floor(x); let v = 0;
    for (let j = Math.max(0, m - R + 1), e = Math.min(a.length - 1, m + R); j <= e; j++) { const d = x - j, t = Math.PI * d * c; v += a[j] * (Math.abs(t) < 1e-6 ? c : c * Math.sin(t) / t) * (0.5 + 0.5 * Math.cos(Math.PI * d / (R + 1))); }
    out[i] = v;
  }
  return out;
}
function trim(a) { // even out the silence at both ends and the loudness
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
const pcm16 = (f) => { const o = new Int16Array(f.length); for (let i = 0; i < f.length; i++) o[i] = Math.max(-1, Math.min(1, f[i])) * 32767; return o; };

onmessage = async ({ data: d }) => {
  try {
    if (d.t === 'check') { await bytes(true); postMessage({ t: 'ready' }); return; } // after a download: only checks the pieces
    if (d.t === 'load') { await load(false); postMessage({ t: 'ready' }); return; }
    if (d.t === 'say') {
      const s = await load(false);
      const t0 = performance.now();
      const pcm = pcm16(await speak(s, d.text, d));
      postMessage({ t: 'pcm', id: d.id, pcm, ms: performance.now() - t0 }, [pcm.buffer]);
    }
  } catch (e) {
    postMessage({ t: 'error', id: d.id, what: String(e && e.message || e) });
  }
};
