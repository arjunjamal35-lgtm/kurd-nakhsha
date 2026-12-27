// v102: the Android app's own update, inside the app: a bar that fills while the new APK comes down, then Android's
// "update this app?" window (KnUpdate, app 1.23+). Older apps open the download page in Chrome, as before.
import { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

const GH = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/releases\//;
const getJson = (u) => fetch(u, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
// the same address as the button on the download page
export async function apkUrl() {
  const [a, m] = await Promise.all([getJson('/apk.json'), getJson('/offline-map.json')]);
  if (typeof a?.url === 'string' && GH.test(a.url) && /\.apk$/.test(a.url)) return a.url;
  if (typeof m?.base === 'string' && GH.test(m.base)) return m.base.replace(/\/releases\/.*$/, '/releases/latest/download/Kurd-Nakhsha.apk');
  return 'https://kurdwaze-barzan.vercel.app/Kurd-Nakhsha.apk';
}
const mb = (b) => Math.max(1, Math.round((b || 0) / 1048576));
const ERR = {
  net: 'ئینتەرنێت پچڕا و داونلۆد تەواو نەبوو',
  space: 'شوێنی بەتاڵ لەسەر مۆبایلەکە بەس نییە',
  notyet: 'وەشانی نوێ هێشتا ئامادە نییە، کەمێکی تر هەوڵ بدەرەوە',
  file: 'فایلەکە بە تەواوی نەگەیشت',
  install: 'پەنجەرەی دامەزراندن نەکرایەوە',
};

// inTrip: () => is a trip running now
export function useAppUpdate(plugin, fallback, inTrip = () => false) {
  const [st, setSt] = useState({ state: 'none' });
  const asked = useRef(false);   // the user pressed «نوێکردنەوە» now: the install window opens by itself at the end
  const waiting = useRef(false); // Android's «allow this app» page is open
  const allowAt = useRef(0);
  const trip = useRef(inTrip); trip.current = inTrip;
  const stNow = useRef(st); stNow.current = st;
  const install = useCallback(async () => {
    asked.current = false;
    try {
      const r = await plugin.install();
      waiting.current = !!r?.needPermission;
      if (waiting.current) allowAt.current = Date.now();
      setSt((s) => ({ ...s, state: 'ready', error: '', allow: !!r?.needPermission }));
    } catch (e) {
      waiting.current = false;
      const s = await Promise.resolve(plugin.status()).catch(() => null);
      setSt(s?.state === 'ready' ? { ...s, error: 'install' } : { state: 'error', error: 'file' });
    }
  }, [plugin]);
  useEffect(() => {
    if (!plugin) return undefined;
    let h = null, dead = false;
    const take = (s) => {
      if (dead || !s) return;
      setSt(s);
      // never over a trip or while the app is off screen: then the button waits
      // (v105: the trip was not looked at: Android's window came over the map while driving)
      if (s.state !== 'ready' || !asked.current) return;
      if (trip.current() || document.visibilityState !== 'visible') asked.current = false; else install();
    };
    try { Promise.resolve(plugin.addListener('progress', take)).then((x) => { h = x; if (dead) h?.remove?.(); }).catch(() => {}); } catch { /* ignore */ }
    Promise.resolve(plugin.status()).then((s) => { if (!dead && s) setSt((c) => (c.state === 'none' ? s : c)); }).catch(() => {});
    // back from Android's «allow this app» page: open the install window
    const back = () => { if (document.visibilityState === 'visible' && waiting.current) { waiting.current = false; setTimeout(() => { if (!dead && !trip.current()) install(); }, 400); } };
    document.addEventListener('visibilitychange', back);
    return () => { dead = true; h?.remove?.(); document.removeEventListener('visibilitychange', back); };
  }, [plugin, install]);
  const start = useCallback(async () => {
    if (!plugin) { fallback(); return; }
    if (st.state === 'downloading') return;
    if (st.state === 'ready') { install(); return; }
    asked.current = true;
    setSt({ state: 'downloading', done: 0, total: 0 });
    try { await plugin.start({ url: await apkUrl() }); } catch { asked.current = false; setSt({ state: 'none' }); fallback(); }
  }, [plugin, fallback, st.state, install]);
  const stop = useCallback(() => { asked.current = false; setSt({ state: 'none' }); Promise.resolve(plugin?.stop()).catch(() => {}); }, [plugin]);
  // v105: downloading, or Android's «allow this app» page was opened in the last 5 minutes: the page must not reload itself
  const busy = useCallback(() => stNow.current.state === 'downloading' || (waiting.current && Date.now() - allowAt.current < 300000), []);
  return { st, start, stop, busy };
}

export default function AppUpdateBar({ up, onClose }) {
  const { st, start, stop } = up;
  const down = st.state === 'downloading';
  const pct = st.total > 0 ? Math.min(100, Math.floor(((st.done || 0) / st.total) * 100)) : 0;
  const text = down ? 'وەشانی نوێ دادەبەزێت…'
    : st.state === 'error' ? ERR[st.error] || ERR.net
      : st.state === 'ready' ? (st.error ? ERR[st.error] : st.allow ? 'ڕێگە بە «Kurd Nakhsha» بدە، پاشان بگەڕێوە ئێرە' : 'وەشانی نوێ ئامادەیە بۆ دامەزراندن')
        : '📲 وەشانێکی نوێی ئەپەکە هەیە';
  return (
    <div className={`kw-apkup ${down ? 'loading' : ''}`} role="group" aria-label="نوێکردنەوەی ئەپ">
      <span role="status">{text}</span>
      {down ? <b dir="ltr" aria-hidden="true">{st.total > 0 ? `${pct}% · ${mb(st.done)}/${mb(st.total)} MB` : '…'}</b>
        : <button className="kw-apkup-go" onClick={start}>{st.state === 'ready' ? 'دامەزراندن' : st.state === 'error' ? 'دووبارە' : 'نوێکردنەوە'}</button>}
      <button className="kw-apkup-x" onClick={() => { if (down) stop(); else onClose(); }} aria-label={down ? 'وەستاندنی داونلۆد' : 'داخستن'}><X size={18} /></button>
      {down && <div className="kw-apkup-bar" role="progressbar" aria-label="داونلۆد" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={{ width: `${pct}%` }} /></div>}
    </div>
  );
}
