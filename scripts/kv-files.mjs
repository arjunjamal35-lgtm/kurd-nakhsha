// v94: puts the Kurdish voice of the blind mode into dist/kv/1/ after the build (it is not kept in the repo):
// the speech program from onnxruntime-web, and the voice model from its GitHub release, checked by its sha256.
// "Homam Kurdish Voice" by Ayoob Nazi, CC BY-SA 4.0 — https://github.com/homam931/kurdish-asr-models
// If the download fails, the build still finishes: the app then says the voice could not be downloaded and keeps the
// Arabic voice.
import { cpSync, mkdirSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
const out = 'dist/kv/1/';
const SIZE = 61545996, SHA = 'bd5f13a7b81d5fe9dce784103410d7f5bce1c4f67c1be41ef244fc25b9927da3';
const URL = 'https://github.com/homam931/kurdish-asr-models/releases/download/Kurdish_TTS_v2/Homam-ckb-kmr-tts-v2-clean.fp16.onnx';
mkdirSync(out + 'ort', { recursive: true });
for (const f of ['ort.wasm.min.js', 'ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs']) cpSync('node_modules/onnxruntime-web/dist/' + f, out + 'ort/' + f);
if (existsSync(out + 'voice.onnx') && statSync(out + 'voice.onnx').size === SIZE) { console.log('kv: model already there'); process.exit(0); }
try {
  let b = null;
  for (let i = 0; i < 3 && !b; i++) {
    try {
      const r = await fetch(URL);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const x = Buffer.from(await r.arrayBuffer());
      if (createHash('sha256').update(x).digest('hex') !== SHA) throw new Error('unexpected file');
      b = x;
    } catch (e) { console.warn('kv: model download try', i + 1, 'failed:', e.message); }
  }
  if (!b) throw new Error('model not downloaded');
  writeFileSync(out + 'voice.onnx', b);
  console.log('kv: model ok', b.length, 'bytes');
} catch (e) {
  console.warn('kv: WARNING, the Kurdish voice is not in this build:', e.message);
}
