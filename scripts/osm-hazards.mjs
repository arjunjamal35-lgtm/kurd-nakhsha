import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const K = 'bump|hump|table|cushion|yes|dip|speed_bump|speed_hump|rumble_strip';
// پارچەکان: سەرەتا کوردستان، پاشان باقی عێراق  [باشوور,ڕۆژئاوا,باکوور,ڕۆژهەڵات]
const AREAS = [
  ['سلێمانی و هەڵەبجە', '34.6,44.6,36.4,46.3'],
  ['هەولێر', '35.6,43.3,37.0,45.0'],
  ['دهۆک و زاخۆ', '36.5,42.3,37.4,44.4'],
  ['کەرکووک و گەرمیان', '34.2,43.3,35.9,45.6'],
  ['ناوەڕاستی عێراق', '31.5,42.0,34.6,46.5'],
  ['باشووری عێراق', '29.0,44.0,31.8,48.8'],
];
const SERVERS = [
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function ask(bbox) {
  const q = `[out:json][timeout:90];(node["highway"="speed_camera"](${bbox});node["traffic_calming"~"^(${K})$"](${bbox});way["traffic_calming"~"^(${K})$"](${bbox}););out center;`;
  for (let round = 1; round <= 3; round++) {
    for (const s of SERVERS) {
      try {
        const r = await fetch(s, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'KurdNakhsha/1.0' } });
        if (r.ok) return (await r.json()).elements || [];
        console.log(`   ${new URL(s).host} → ${r.status}`);
      } catch (e) { console.log(`   ${new URL(s).host} → ${e.cause?.code || e.message}`); }
    }
    console.log(`   ⏳ ${round * 15} چرکە چاوەڕێ دەکەم...`); await wait(round * 15000);
  }
  return null;
}
const osm = []; let failed = 0;
for (const [name, bbox] of AREAS) {
  console.log(`📍 ${name}...`);
  const els = await ask(bbox);
  if (!els) { console.log('   ❌ نەهات'); failed++; continue; }
  for (const e of els) {
    const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
    if (lat == null) continue;
    const t = e.tags || {}, cam = t.highway === 'speed_camera', lim = parseInt(t.maxspeed, 10);
    osm.push({ type: cam ? 'camera' : 'bump', sub: cam ? 'کامێرای خێرایی' : 'تاسە', ...(cam && lim > 0 ? { limit: lim } : {}), pos: [+lat.toFixed(6), +lon.toFixed(6)] });
  }
  console.log(`   ✅ ${els.length}`);
  await wait(3000);
}
const file = 'public/hazards.json';
const mine = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
const near = (a, b) => Math.abs(a.pos[0] - b.pos[0]) < 0.0002 && Math.abs(a.pos[1] - b.pos[1]) < 0.0002;
const all = [...mine];
for (const x of osm) if (!all.some((m) => m.type === x.type && near(m, x))) all.push(x);
writeFileSync(file, JSON.stringify(all));
const c = (l, ty) => l.filter((x) => x.type === ty).length;
console.log(`\n✅ لە OpenStreetMap: ${c(osm, 'camera')} کامێرا، ${c(osm, 'bump')} تاس`);
console.log(`📦 کۆی گشتی لە ئەپەکە: ${c(all, 'camera')} کامێرا، ${c(all, 'bump')} تاس`);
if (failed === AREAS.length) process.exit(1);
