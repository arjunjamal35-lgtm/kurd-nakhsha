// v52 (v53: + roads for directions and place names for search): menu row "نەخشەی عێراق بۆ بێ ئینتەرنێت" — Android app only (see offline.js)
import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { offlineSupported, offlineInfo, offlineStatus, offlineStart, offlineStop, offlineRemove, onOfflineProgress, offlineReady } from './offline.js';

const USED_AT_START = offlineReady(); // the map style is chosen once, when the app opens
const mb = (b) => `${Math.max(1, Math.round((b || 0) / 1048576))} MB`;
const pct = (a, b) => `${Math.min(100, Math.floor(((a || 0) / Math.max(1, b || 1)) * 100))}%`;
const ERR = {
  space: 'شوێنی بەتاڵ لەسەر مۆبایلەکە بەس نییە',
  net: 'ئینتەرنێت پچڕا — دواتر بەردەوام بە',
  checksum: 'فایلەکە بە تەواوی نەگەیشت — دووبارە دایبەزێنەوە',
  size: 'فایلەکە بە تەواوی نەگەیشت — دووبارە دایبەزێنەوە',
};

export default function OfflineMap({ native, flash, nav, onOldApp }) {
  const [open, setOpen] = useState(false);
  const [st, setSt] = useState(null); // what is on the phone
  const [info, setInfo] = useState(null); // what is on the server
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!offlineSupported) return undefined;
    offlineStatus().then(setSt).catch(() => {});
    return onOfflineProgress(setSt);
  }, []);
  useEffect(() => {
    if (!open || !offlineSupported || (info && !info.failed)) return; // v74: asks again after a failure (menu opened with no internet)
    offlineInfo().then(setInfo).catch(() => setInfo({ failed: true }));
  }, [open]); // eslint-disable-line

  if (!native) return null; // the website: nothing changes
  if (!offlineSupported) {
    return <button className="kw-setting" onClick={onOldApp}><span><Download size={19} /> نەخشەی عێراق بۆ بێ ئینتەرنێت</span><small>ئەپی نوێ پێویستە</small></button>;
  }

  const state = st?.state || 'none';
  const ready = !!st?.ready;
  const oldApp = !st?.has; // build 7 can keep only the map, not the roads or the place names
  const has = st?.has || { map: ready };
  const missing = ready && !oldApp && (info?.files || []).some((f) => !has[f.kind]);
  const newer = ready && info?.version && (String(info.version) !== String(st.version || '') || missing);
  const parts = (info?.files || []).map((f) => f.kind);
  const what = [parts.includes('map') || !parts.length ? 'نەخشە' : '', !oldApp && parts.includes('roads') ? 'ڕێگاکان بۆ ڕێنمایی' : '', !oldApp && parts.includes('places') ? 'ناوی شوێنەکان بۆ گەڕان' : ''].filter(Boolean).join('، ');
  const onPhone = [has.map ? 'نەخشە' : '', has.roads ? 'ڕێگاکان' : '', has.places ? 'ناوی شوێنەکان' : ''].filter(Boolean).join('، ');
  const go = async () => {
    if (!info?.url) return;
    const need = oldApp ? info.mapSize || info.size : info.size;
    if ((st?.free || 0) && st.free < need + 60 * 1048576) { flash(`${ERR.space} (${mb(need)} پێویستە)`, 'err'); return; }
    setBusy(true);
    try { setSt(await offlineStart(info)); flash(st?.metered ? 'دابەزاندن دەستی پێکرد — بە Wi‑Fi باشترە' : 'دابەزاندن دەستی پێکرد'); }
    catch { flash('نەتوانرا دەست پێ بکرێت — ئینتەرنێت بپشکنە', 'err'); }
    setBusy(false);
  };
  const remove = async () => {
    if (nav) { flash('سەرەتا ڕێنماییەکە تەواو بکە', 'warn'); return; }
    setBusy(true);
    try { setSt(await offlineRemove()); flash('نەخشەی سەر مۆبایلەکە سڕایەوە'); if (USED_AT_START) setTimeout(() => location.reload(), 900); }
    catch { flash('نەتوانرا بسڕدرێتەوە', 'err'); }
    setBusy(false);
  };

  let line;
  if (state === 'downloading') line = `دابەزاندن… ${pct(st.done, st.total)} · ${mb(st.done)} / ${mb(st.total)}`;
  else if (state === 'checking') line = 'پشکنینی فایلەکە…';
  else if (state === 'error') line = ERR[st.error] || 'دابەزاندن ڕاگیرا — دووبارە هەوڵ بدەرەوە';
  else if (state === 'paused') line = `ڕاگیراوە · ${pct(st.partDone, st.partTotal)}`;
  else if (ready) line = `لەسەر مۆبایلەکەتە ✓ · ${onPhone} · ${mb(st.size)}`;
  else line = 'دانەبەزێنراوە';

  return (
    <div className="kw-setting kw-added kw-offmap">
      <button className="kw-added-head" onClick={() => setOpen((v) => !v)}>
        <span><Download size={19} /> نەخشەی عێراق بۆ بێ ئینتەرنێت</span><small>{state === 'downloading' ? pct(st.done, st.total) : ready ? '✓' : ''} {open ? '▲' : '▼'}</small>
      </button>
      {open && (
        <div className="kw-offmap-body">
          <p>{line}</p>
          {state === 'downloading' && <div className="kw-offmap-bar"><i style={{ width: `${Math.min(100, Math.floor(((st.done || 0) / Math.max(1, st.total || 1)) * 100))}%` }} /></div>}
          {!ready && state === 'none' && (
            info == null ? <p>…</p>
              : info.failed ? <p>زانیاری نەخشەکە نەهات — ئینتەرنێت بپشکنە و ئەم بەشە دووبارە بکەرەوە.</p>
              : info.notReady ? <p>فایلی نەخشەکە هێشتا لەسەر سێرڤەر ئامادە نییە.</p>
                : <p>هەموو عێراق تا ئاستی کۆڵان ({what})، {mb(oldApp ? info.mapSize || info.size : info.size)}. یەک جار دادەبەزێت و پاشان بێ ئینتەرنێت کار دەکات.{st?.metered ? ' بە Wi‑Fi باشترە.' : ''}</p>
          )}
          {ready && <p>کاتێک ئینتەرنێت نییە، نەخشەکە لەم فایلەوە دەخوێنرێتەوە{has.roads && st.routing ? '، ڕێگا و ڕێنمایی لەسەر مۆبایلەکە حیساب دەکرێت' : ''}{has.places ? ' و گەڕان بە ناوی شوێنەکان کار دەکات' : ''}. ساتەلایت ئینتەرنێتی دەوێت.</p>}
          {ready && has.roads && !st.routing && <p>ڕێنمایی بێ ئینتەرنێت لەم مۆبایلە کار ناکات (ئەندرۆید ٧ یان نوێتر پێویستە). نەخشە و گەڕان کار دەکەن.</p>}
          {oldApp && info?.files?.length > 1 && <button className="kw-offline-btn" onClick={onOldApp}>ڕێنمایی و گەڕان بێ ئینتەرنێت: ئەپی نوێ دابەزێنە</button>}
          {ready && !USED_AT_START && <button className="kw-offline-btn" onClick={() => location.reload()}>دەستپێکردنی نەخشەی سەر مۆبایل</button>}
          <div className="kw-offmap-actions">
            {(state === 'none' && !ready && info?.url) && <button className="kw-offline-btn" disabled={busy} onClick={go}>دابەزاندن ({mb(oldApp ? info.mapSize || info.size : info.size)})</button>}
            {(state === 'paused' || state === 'error') && info?.url && <button className="kw-offline-btn" disabled={busy} onClick={go}>بەردەوامبوون</button>}
            {newer && state !== 'downloading' && state !== 'checking' && state !== 'paused' && state !== 'error' && <button className="kw-offline-btn" disabled={busy} onClick={go}>{missing ? 'زیادکردنی ڕێگا و ناوەکان' : 'نوێکردنەوە'} ({mb(oldApp ? info.mapSize || info.size : info.size)})</button>}
            {state === 'downloading' && <button className="kw-offline-btn" onClick={() => offlineStop().then((s) => s && setSt(s)).catch(() => {})}>وەستاندن</button>}
            {(ready || state === 'paused' || state === 'error') && <button className="kw-offline-btn kw-offmap-del" disabled={busy} onClick={remove}>سڕینەوە</button>}
          </div>
        </div>
      )}
    </div>
  );
}
