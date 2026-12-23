import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, Mic, Square, Play, Trash2, Download, Upload, Check, FileAudio } from 'lucide-react';
import { PHRASES, TEXT, saveClip, deleteClip, getClipBlob, loadVoice, clipSource, say, stopVoice } from './voice.js';

const pickMime = () => {
  if (typeof MediaRecorder === 'undefined') return '';
  return ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported?.(m)) || '';
};
const extFor = (type = '') => (type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : type.includes('mpeg') ? 'mp3' : type.includes('wav') ? 'wav' : 'webm');

function downloadBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export default function VoiceStudio({ onClose, flash }) {
  const [, force] = useState(0);
  const refresh = () => force((n) => n + 1);
  const [recKey, setRecKey] = useState(null);
  const recRef = useRef(null);
  const fileRef = useRef(null);
  const uploadFor = useRef(null);

  useEffect(() => { loadVoice().then(refresh); return () => { stopVoice(); recRef.current?.stop?.(); }; }, []);

  const startRec = async (key) => {
    if (recKey) return stopRec();
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { flash('ئەم وێبگەڕە تۆمارکردنی دەنگ پشتگیری ناکات', 'err'); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const mime = pickMime();
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' });
        if (blob.size > 800) { await saveClip(key, blob); flash('تۆمار کرا ✓'); say([key], { useTts: false, interrupt: true, force: true }); }
        setRecKey(null); recRef.current = null; refresh();
      };
      recRef.current = rec; setRecKey(key); rec.start();
      setTimeout(() => { if (recRef.current === rec && rec.state === 'recording') rec.stop(); }, 9000); // v85: long sentences need more than 6 s
    } catch { flash('مۆڵەتی مایکرۆفۆن بدە', 'err'); }
  };
  const stopRec = () => { if (recRef.current?.state === 'recording') recRef.current.stop(); };

  const onFile = async (e) => {
    const f = e.target.files?.[0]; const key = uploadFor.current; e.target.value = '';
    if (!f || !key) return;
    await saveClip(key, f); flash('فایلەکە دانرا ✓'); refresh(); say([key], { useTts: false, interrupt: true, force: true });
  };

  const download = async (key) => {
    const blob = await getClipBlob(key);
    if (!blob) { flash('ئەم دەنگە لەم مۆبایلەدا تۆمار نەکراوە', 'err'); return; }
    downloadBlob(blob, `${key}.${extFor(blob.type)}`);
  };
  const downloadAll = async () => {
    const keys = Object.keys(TEXT).filter((k) => clipSource(k) === 'local');
    if (!keys.length) { flash('هێشتا هیچ دەنگێک تۆمار نەکراوە', 'err'); return; }
    for (const k of keys) { await download(k); await new Promise((r) => setTimeout(r, 450)); }
  };

  const mine = Object.keys(TEXT).filter((k) => clipSource(k) === 'local');
  const deleteMine = async () => {
    if (!window.confirm(`هەموو ${mine.length} تۆمارەکەی خۆت لەسەر ئەم مۆبایلە دەسڕدرێنەوە و دەنگی ئەپەکە بەکاردێت. دڵنیایت؟`)) return;
    for (const k of mine) await deleteClip(k);
    refresh(); flash('تۆمارەکانی خۆت سڕانەوە — ئێستا دەنگی ئەپەکە بەکاردێت');
  };
  const all = Object.keys(TEXT); const ready = all.filter((k) => clipSource(k)).length;

  return (
    <div className="kw-full kw-studio">
      <div className="kw-full-head">
        <button className="kw-icon" onClick={onClose} aria-label="گەڕانەوە"><ChevronLeft size={24} style={{ transform: 'scaleX(-1)' }} /></button>
        <div className="kw-studio-title"><b>دەنگی ڕێنمایی بە سۆرانی</b><small>{ready} لە {all.length} ئامادەیە</small></div>
      </div>
      <div className="kw-full-body">
        <div className="kw-studio-help">
          <b>🎙</b> دابگرە و ڕستەکە بخوێنەوە، پاشان دووبارە دابگرە. <b>▶</b> بۆ گوێگرتن.
          <div className="kw-studio-actions">
            <button onClick={() => say(['in_300', 'right'], { interrupt: true, force: true })}><Play size={16} /> تاقیکردنەوە</button>
            <button onClick={downloadAll}><Download size={16} /> دابەزاندنی هەموو</button>
            {mine.length > 0 && <button className="kw-danger" onClick={deleteMine}><Trash2 size={16} /> سڕینەوەی تۆمارەکانی خۆم ({mine.length})</button>}
          </div>
        </div>
        {PHRASES.map((g) => (
          <div key={g.group}>
            <div className="kw-studio-group">{g.group}</div>
            {g.items.map(([key, text]) => {
              const src = clipSource(key); const rec = recKey === key;
              return (
                <div key={key} className={`kw-clip ${rec ? 'rec' : ''}`}>
                  <span className={`kw-clip-state ${src || ''}`}>{src === 'local' ? <Check size={15} /> : src === 'file' ? <FileAudio size={15} /> : null}</span>
                  <div className="kw-clip-txt"><b>{text}</b><small dir="ltr">{key}</small></div>
                  <div className="kw-clip-btns">
                    <button className={`rec-btn ${rec ? 'on' : ''}`} onClick={() => (rec ? stopRec() : startRec(key))} aria-label="تۆمار">{rec ? <Square size={16} /> : <Mic size={17} />}</button>
                    <button onClick={() => say([key], { useTts: true, interrupt: true, force: true })} aria-label="لێدان"><Play size={16} /></button>
                    <button onClick={() => { uploadFor.current = key; fileRef.current?.click(); }} aria-label="فایل"><Upload size={16} /></button>
                    {src === 'local' && <button onClick={() => download(key)} aria-label="دابەزاندن"><Download size={16} /></button>}
                    {src === 'local' && <button onClick={async () => { await deleteClip(key); refresh(); }} aria-label="سڕینەوە"><Trash2 size={16} /></button>}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
        <input ref={fileRef} type="file" accept="audio/*" hidden onChange={onFile} />
      </div>
    </div>
  );
}
