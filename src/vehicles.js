// Original top-down vehicle drawings with 3D-style shading (vector: sharp on any screen).
// Each returns an SVG string. viewBox 0 0 60 100, nose pointing up.

const uid = (() => { let n = 0; return () => `v${++n}`; })();

function defs(id, c) {
  return `
  <defs>
    <linearGradient id="${id}b" x1="0" x2="1">
      <stop offset="0" stop-color="${c.dark}"/><stop offset=".18" stop-color="${c.base}"/>
      <stop offset=".5" stop-color="${c.light}"/><stop offset=".82" stop-color="${c.base}"/><stop offset="1" stop-color="${c.dark}"/>
    </linearGradient>
    <linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#9fd8ff"/><stop offset=".35" stop-color="#2b5c86"/><stop offset="1" stop-color="#10263d"/>
    </linearGradient>
    <linearGradient id="${id}r" x1="0" x2="1">
      <stop offset="0" stop-color="${c.base}"/><stop offset=".5" stop-color="${c.roof || c.light}"/><stop offset="1" stop-color="${c.base}"/>
    </linearGradient>
    <radialGradient id="${id}h" cx=".5" cy=".3" r=".6">
      <stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </radialGradient>
    <filter id="${id}s" x="-40%" y="-20%" width="180%" height="140%"><feGaussianBlur stdDeviation="3.2"/></filter>
  </defs>`;
}
const shadow = (id, w = 46, h = 92) => `<ellipse cx="30" cy="53" rx="${w / 2}" ry="${h / 2}" fill="rgba(0,0,0,.38)" filter="url(#${id}s)"/>`;
const lights = (yF = 9, yR = 92, x1 = 13, x2 = 41) => `
  <rect x="${x1}" y="${yF}" width="7" height="3.6" rx="1.8" fill="#fffbe0"/><rect x="${x2}" y="${yF}" width="7" height="3.6" rx="1.8" fill="#fffbe0"/>
  <rect x="${x1}" y="${yR}" width="7" height="2.8" rx="1.4" fill="#ff3b3b"/><rect x="${x2}" y="${yR}" width="7" height="2.8" rx="1.4" fill="#ff3b3b"/>`;
const mirrors = (y, c) => `<ellipse cx="7.5" cy="${y}" rx="3.2" ry="2.2" fill="${c.dark}"/><ellipse cx="52.5" cy="${y}" rx="3.2" ry="2.2" fill="${c.dark}"/>`;
const wrap = (inner, size) => `<svg viewBox="0 0 60 100" width="${size * 0.6}" height="${size}" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;

const PALETTE = {
  sedan: { base: '#1677e8', light: '#5cb2ff', dark: '#0a3f85', roof: '#3d9bff' },
  taxi: { base: '#ffbf00', light: '#ffe066', dark: '#a06b00', roof: '#ffd23f' },
  suv: { base: '#2f3b4c', light: '#6b7d95', dark: '#141b25', roof: '#4a5a70' },
  pickup: { base: '#e8eef5', light: '#ffffff', dark: '#8a98aa', roof: '#f6f9fc' },
  truck: { base: '#d6342c', light: '#ff6b5e', dark: '#7d1712', roof: '#f0544a' },
};

function sedan(c, size, taxi = false) {
  const id = uid();
  return wrap(`${defs(id, c)}${shadow(id)}
    ${mirrors(31, c)}
    <rect x="8" y="5" width="44" height="90" rx="17" fill="url(#${id}b)" stroke="rgba(255,255,255,.85)" stroke-width="1.6"/>
    <path d="M14 14 Q30 7 46 14 L44 26 Q30 22 16 26 Z" fill="url(#${id}h)"/>
    <path d="M13 29 Q30 22 47 29 L44 41 Q30 37 16 41 Z" fill="url(#${id}g)"/>
    <rect x="15" y="42" width="30" height="24" rx="6" fill="url(#${id}r)"/>
    <rect x="17" y="43.5" width="26" height="6" rx="3" fill="#fff" opacity=".22"/>
    <path d="M16 68 Q30 72 44 68 L46 78 Q30 83 14 78 Z" fill="url(#${id}g)" opacity=".92"/>
    <path d="M12 44 L14.5 66 M48 44 L45.5 66" stroke="${c.dark}" stroke-width="1.2" opacity=".6"/>
    ${taxi ? `<rect x="20" y="49" width="20" height="9" rx="2.5" fill="#1d1d1d"/><text x="30" y="56.2" text-anchor="middle" font-family="Arial,sans-serif" font-weight="900" font-size="6.6" fill="#ffd400">TAXI</text>
      <g fill="#1d1d1d">${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="${9 + (i % 2) * 2}" y="${46 + i * 3}" width="2" height="3"/><rect x="${49 + ((i + 1) % 2) * 2}" y="${46 + i * 3}" width="2" height="3"/>`).join('')}</g>` : ''}
    ${lights()}`, size);
}

function suv(c, size) {
  const id = uid();
  return wrap(`${defs(id, c)}${shadow(id, 50, 94)}
    ${mirrors(30, c)}
    <rect x="7" y="4" width="46" height="92" rx="11" fill="url(#${id}b)" stroke="rgba(255,255,255,.8)" stroke-width="1.6"/>
    <path d="M13 11 H47 V22 H13 Z" fill="url(#${id}h)"/>
    <path d="M12 25 Q30 20 48 25 L46 36 H14 Z" fill="url(#${id}g)"/>
    <rect x="13" y="37" width="34" height="40" rx="4" fill="url(#${id}r)"/>
    <path d="M16 39 V75 M44 39 V75" stroke="#c9d3df" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M16 46 H44 M16 58 H44 M16 70 H44" stroke="#c9d3df" stroke-width="1.1" opacity=".7"/>
    <path d="M14 79 H46 L45 88 H15 Z" fill="url(#${id}g)" opacity=".9"/>
    ${lights(7.5, 92.5, 11, 42)}`, size);
}

function pickup(c, size) {
  const id = uid();
  return wrap(`${defs(id, c)}${shadow(id, 48, 94)}
    ${mirrors(30, c)}
    <rect x="8" y="4" width="44" height="92" rx="12" fill="url(#${id}b)" stroke="rgba(120,135,155,.9)" stroke-width="1.4"/>
    <path d="M14 11 H46 V22 H14 Z" fill="url(#${id}h)"/>
    <path d="M13 25 Q30 20 47 25 L45 35 H15 Z" fill="url(#${id}g)"/>
    <rect x="14" y="36" width="32" height="15" rx="4" fill="url(#${id}r)"/>
    <path d="M15 52 H45 L44 57 H16 Z" fill="url(#${id}g)" opacity=".9"/>
    <rect x="12" y="59" width="36" height="33" rx="3" fill="#2a3442"/>
    <rect x="14.5" y="61.5" width="31" height="28" rx="2" fill="#3a4658"/>
    <path d="M18 63 V88 M24 63 V88 M30 63 V88 M36 63 V88 M42 63 V88" stroke="#4d5b70" stroke-width="1.4"/>
    ${lights(7.5, 92.6, 12, 41)}`, size);
}

function truck(c, size) {
  const id = uid();
  return wrap(`${defs(id, c)}${shadow(id, 52, 96)}
    <ellipse cx="6.5" cy="17" rx="3" ry="2.4" fill="${c.dark}"/><ellipse cx="53.5" cy="17" rx="3" ry="2.4" fill="${c.dark}"/>
    <rect x="9" y="3" width="42" height="27" rx="8" fill="url(#${id}b)" stroke="rgba(255,255,255,.85)" stroke-width="1.5"/>
    <path d="M13 10 Q30 6 47 10 L45 19 Q30 16 15 19 Z" fill="url(#${id}g)"/>
    <rect x="14" y="20" width="32" height="8" rx="2.5" fill="url(#${id}r)"/>
    <rect x="27" y="29" width="6" height="4" fill="#333"/>
    <rect x="6" y="32" width="48" height="65" rx="3" fill="url(#cargo${id})" stroke="#8c96a3" stroke-width="1.2"/>
    <defs><linearGradient id="cargo${id}" x1="0" x2="1"><stop offset="0" stop-color="#9aa5b3"/><stop offset=".5" stop-color="#f4f7fa"/><stop offset="1" stop-color="#9aa5b3"/></linearGradient></defs>
    <path d="M6 41 H54 M6 50 H54 M6 59 H54 M6 68 H54 M6 77 H54 M6 86 H54" stroke="#b9c2cd" stroke-width="1"/>
    <rect x="12" y="5" width="7" height="3.4" rx="1.7" fill="#fffbe0"/><rect x="41" y="5" width="7" height="3.4" rx="1.7" fill="#fffbe0"/>
    <rect x="8" y="94" width="8" height="2.6" rx="1.3" fill="#ff3b3b"/><rect x="44" y="94" width="8" height="2.6" rx="1.3" fill="#ff3b3b"/>`, size);
}

export const VEHICLES = {
  sedan: { label: 'ئۆتۆمبێل', svg: (s) => sedan(PALETTE.sedan, s) },
  taxi: { label: 'تەکسی', svg: (s) => sedan(PALETTE.taxi, s, true) },
  suv: { label: 'بەرز (SUV)', svg: (s) => suv(PALETTE.suv, s) },
  truck: { label: 'بارهەڵگر', svg: (s) => truck(PALETTE.truck, s) },
};
export const vehicleSvg = (type, size = 64) => (VEHICLES[type] || VEHICLES.sedan).svg(size);
