// Thin imperative wrapper around MapLibre GL (vector map, rotation + 3D tilt)
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { vehicleSvg } from './vehicles.js';
import { offlineStyleUrl } from './offline.js';

const STYLE = 'https://tiles.openfreemap.org/styles/liberty';
export const ROUTE_TILE_MAX = 3000; // v52: OpenFreeMap's limit for one offline download (was 5,000)
// our own Kurdish-aware shaping (public/rtl-kurdish.js): keeps Sorani words joined on the map
const RTL_PLUGIN = `${typeof location !== 'undefined' ? location.origin : ''}/rtl-kurdish.js`;

try {
  if (maplibregl.getRTLTextPluginStatus?.() === 'unavailable') maplibregl.setRTLTextPlugin(RTL_PLUGIN, true);
} catch { /* already set */ }

const ll = (p) => [p[1], p[0]]; // [lat,lng] -> [lng,lat]

/* ---------- marker artwork (original drawings) ---------- */
const CAR_SVG = `
<svg viewBox="0 0 48 72" width="40" height="60" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="kwBody" x1="0" x2="1"><stop offset="0" stop-color="#0b6fd6"/><stop offset=".5" stop-color="#2b9bff"/><stop offset="1" stop-color="#0b6fd6"/></linearGradient>
  </defs>
  <ellipse cx="24" cy="38" rx="21" ry="32" fill="rgba(0,0,0,.22)"/>
  <rect x="6" y="4" width="36" height="62" rx="14" fill="url(#kwBody)" stroke="#fff" stroke-width="3"/>
  <path d="M11 22 Q24 14 37 22 L35 31 Q24 27 13 31 Z" fill="#0d2a4a" opacity=".85"/>
  <path d="M13 50 Q24 53 35 50 L36 57 Q24 61 12 57 Z" fill="#0d2a4a" opacity=".75"/>
  <rect x="13" y="32" width="22" height="17" rx="4" fill="#3aa7ff"/>
  <rect x="9" y="6" width="8" height="4" rx="2" fill="#fff8c2"/><rect x="31" y="6" width="8" height="4" rx="2" fill="#fff8c2"/>
  <rect x="9" y="61" width="7" height="3" rx="1.5" fill="#ff4d4d"/><rect x="32" y="61" width="7" height="3" rx="1.5" fill="#ff4d4d"/>
</svg>`;

const WALK_SVG = `
<svg viewBox="0 0 60 60" width="56" height="56" xmlns="http://www.w3.org/2000/svg">
  <path d="M30 30 L14 4 A30 30 0 0 1 46 4 Z" fill="rgba(26,140,255,.28)"/>
  <circle cx="30" cy="30" r="13" fill="#1a8cff" stroke="#fff" stroke-width="4"/>
</svg>`;

const DOT_SVG = `
<svg viewBox="0 0 60 60" width="52" height="52" xmlns="http://www.w3.org/2000/svg">
  <circle cx="30" cy="30" r="24" fill="rgba(26,140,255,.18)"/>
  <path d="M30 8 L36 18 L24 18 Z" fill="#1a8cff"/>
  <circle cx="30" cy="30" r="11" fill="#1a8cff" stroke="#fff" stroke-width="4"/>
</svg>`;

const el = (cls, html) => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; d.setAttribute('role', 'img'); return d; }; // v91: role, so a screen reader may read the marker's label

/* ---------- map colours: soft, high-contrast roads ---------- */
const PALETTES = {
  light: { bg: '#eef0f2', water: '#9fd3f6', green: '#c7ebc4', building: '#dfdcd7', motorway: '#ffc94a', motorwayCase: '#e3a412', major: '#ffe48a', majorCase: '#e2c25a', minor: '#ffffff', minorCase: '#cfd4da', rail: '#c5c8cc' },
  dark: { bg: '#1b2433', water: '#0e3554', green: '#1e3a2e', building: '#2a3444', motorway: '#c8902a', motorwayCase: '#7a5512', major: '#8a7a45', majorCase: '#4a4128', minor: '#3a4659', minorCase: '#232d3c', rail: '#3a4454' },
};

let satOn = false;
const SAT_TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const OUR_LAYERS = /^(route|routes|traffic|kw)/;
let applySat = () => {};
function makeApplySat(map) {
  return (on) => {
    if (on && !map.getSource('sat')) map.addSource('sat', { type: 'raster', tiles: [SAT_TILES], tileSize: 256, maxzoom: 19, attribution: 'Esri, Maxar, Earthstar Geographics' });
    const layers = map.getStyle()?.layers || [];
    if (on && !map.getLayer('sat')) {
      const firstSymbol = layers.find((l) => l.type === 'symbol' && !OUR_LAYERS.test(l.id))?.id;
      map.addLayer({ id: 'sat', type: 'raster', source: 'sat', paint: { 'raster-fade-duration': 150 } }, firstSymbol);
    }
    if (map.getLayer('sat')) map.setLayoutProperty('sat', 'visibility', on ? 'visible' : 'none');
    // street names readable on photos: white text with a dark outline
    for (const l of layers) {
      if (l.type !== 'symbol' || OUR_LAYERS.test(l.id)) continue;
      try {
        if (on) { map.setPaintProperty(l.id, 'text-color', '#ffffff'); map.setPaintProperty(l.id, 'text-halo-color', 'rgba(0,0,0,0.85)'); map.setPaintProperty(l.id, 'text-halo-width', 1.6); }
      } catch { /* layer without text */ }
    }
  };
}

function recolor(map, theme) {
  const c = PALETTES[theme];
  const set = (id, prop, val) => { try { map.setPaintProperty(id, prop, val); } catch { /* layer lacks prop */ } };
  for (const layer of map.getStyle()?.layers || []) {
    const id = layer.id.toLowerCase();
    const t = layer.type;
    if (t === 'background') set(layer.id, 'background-color', c.bg);
    else if (t === 'fill' && /water|ocean|lake|river/.test(id)) set(layer.id, 'fill-color', c.water);
    else if (t === 'line' && /waterway|river|stream/.test(id)) set(layer.id, 'line-color', c.water);
    else if (t === 'fill' && /park|grass|wood|forest|landcover|green|garden|cemetery|pitch|landuse_park/.test(id)) set(layer.id, 'fill-color', c.green);
    else if (t === 'fill' && /landuse|residential/.test(id)) set(layer.id, 'fill-color', c.bg);
    else if ((t === 'fill' || t === 'fill-extrusion') && /building/.test(id)) set(layer.id, `${t}-color`, c.building);
    else if (t === 'line' && /rail|transit/.test(id)) set(layer.id, 'line-color', c.rail);
    else if (t === 'line' && /(road|highway|bridge|tunnel)/.test(id) && !/path|track|pedestrian|footway|cycle|steps/.test(id)) {
      const casing = /casing|outline/.test(id);
      if (/motorway|trunk/.test(id)) set(layer.id, 'line-color', casing ? c.motorwayCase : c.motorway);
      else if (/primary|secondary/.test(id)) set(layer.id, 'line-color', casing ? c.majorCase : c.major);
      else set(layer.id, 'line-color', casing ? c.minorCase : c.minor);
    } else if (t === 'symbol') {
      set(layer.id, 'text-color', theme === 'dark' ? '#d6dee8' : '#3d4b5c');
      set(layer.id, 'text-halo-color', theme === 'dark' ? '#1b2433' : '#ffffff');
    }
  }
}

/* ---------- v58: 3D buildings and sky (v64: no raised mountains, v66: no hill shading) ---------- */
const SKY = {
  light: { 'sky-color': '#9ccbf2', 'horizon-color': '#e6f1fb', 'fog-color': '#eef0f2', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.75, 'atmosphere-blend': 0.6 },
  dark: { 'sky-color': '#0b1626', 'horizon-color': '#243650', 'fog-color': '#1b2433', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.75, 'atmosphere-blend': 0.4 },
};
// v59: the normal view looks like v57 again (no haze at the horizon); the sky is only part of the 3D view
const skyOn = new WeakSet();
function firstBaseLayerAbove(map, re) {
  const layers = map.getStyle()?.layers || [];
  return layers.find((l) => !OUR_LAYERS.test(l.id) && (l.type === 'symbol' || re.test(l.id)))?.id;
}
function buildingSource(map) {
  const l = (map.getStyle()?.layers || []).find((x) => x['source-layer'] === 'building' && x.source);
  return l ? l.source : null;
}
function applyRelief(map, { theme, sat, view3d }) {
  try {
    // v66: no hill shading any more. Each piece of height data was prepared on the phone's graphics chip with a
    // stop-and-wait step, so turning 3D on froze the map for a moment, longest with a long route on screen
    // (zoomed out, tilted: dozens of pieces at once). The 3D view is now tilt, 3D buildings and sky only.
    if (map.getLayer('kw-hillshade')) map.removeLayer('kw-hillshade');
    if (map.getSource('kw-dem-hs')) map.removeSource('kw-dem-hs');
    // 3D buildings: use the style's own 3D layer when it has one, otherwise add ours
    const own3d = (map.getStyle()?.layers || []).some((l) => l.type === 'fill-extrusion' && l.id !== 'kw-buildings-3d');
    const bsrc = buildingSource(map);
    if (view3d && !own3d && bsrc && !map.getLayer('kw-buildings-3d')) {
      map.addLayer({
        id: 'kw-buildings-3d', type: 'fill-extrusion', source: bsrc, 'source-layer': 'building', minzoom: 14,
        paint: {
          'fill-extrusion-color': theme === 'dark' ? '#2f3a4c' : '#dcd8d2',
          'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14, 0, 15.5, ['coalesce', ['get', 'render_height'], ['get', 'height'], 7]],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], ['get', 'min_height'], 0],
          'fill-extrusion-opacity': 0.85,
        },
      }, firstBaseLayerAbove(map, /^$/));
    }
    if (map.getLayer('kw-buildings-3d')) {
      map.setLayoutProperty('kw-buildings-3d', 'visibility', view3d && !sat ? 'visible' : 'none');
      map.setPaintProperty('kw-buildings-3d', 'fill-extrusion-color', theme === 'dark' ? '#2f3a4c' : '#dcd8d2');
    }
    // v64: no raised mountains at all (they froze the map for seconds and blurred the streets close up)
    if (map.getTerrain?.()) map.setTerrain(null);
    if (view3d) { map.setSky?.(SKY[theme] || SKY.light); skyOn.add(map); }
    else if (skyOn.has(map)) { map.setSky?.(undefined); skyOn.delete(map); } // back to the style's own (none)
  } catch { /* style not ready or an older phone: keep the flat map */ }
}

// v58: a small arrow drawn on the route line, so the direction of travel is always clear
function addArrowImage(map) {
  if (map.hasImage?.('kw-arrow')) return;
  const size = 32;
  const c = document.createElement('canvas'); c.width = size; c.height = size;
  const g = c.getContext('2d'); if (!g) return;
  g.strokeStyle = '#ffffff'; g.lineWidth = 5; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(11, 8); g.lineTo(21, 16); g.lineTo(11, 24); g.stroke();
  map.addImage('kw-arrow', g.getImageData(0, 0, size, size), { pixelRatio: 2 });
}

/* ---------- the map object ---------- */
export function createMap(container, center, handlers) {
  const map = new maplibregl.Map({
    // v52: inside the Android app, once the map of Iraq is on the phone, the style comes through it (works without internet)
    container, style: offlineStyleUrl(maplibregl) || STYLE, center: ll(center), zoom: 13, maxPitch: 65,
    attributionControl: false, fadeDuration: 150,
  });
  applySat = makeApplySat(map);

  let theme = 'light';
  let view3d = false; // v58
  let navOn = false;
  const setNav = (on) => { overview = false; if (navOn === on) return; navOn = on; };
  const relief = () => applyRelief(map, { theme, sat: satOn, view3d });
  // v66: the whole route is on screen (routes card). Tilting it at 55 degrees pushed the route down behind the
  // card and filled the top half with far-away sky, so it is tilted less there, and zoomed out a little.
  let overview = false;
  const OVERVIEW_PITCH = 40, OVERVIEW_ZOOM_OUT = 0.35;
  let loaded = false;
  const pending = [];
  const whenReady = (fn) => (loaded ? fn() : pending.push(fn));

  map.on('load', () => {
    map.addSource('routes', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    const width = ['interpolate', ['linear'], ['zoom'], 10, 4, 14, 8, 17, 14, 19, 22];
    const casingWidth = ['interpolate', ['linear'], ['zoom'], 10, 7, 14, 12, 17, 19, 19, 28];
    map.addLayer({ id: 'route-alt-casing', type: 'line', source: 'routes', filter: ['==', ['get', 'active'], false], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': casingWidth } });
    map.addLayer({ id: 'route-alt', type: 'line', source: 'routes', filter: ['==', ['get', 'active'], false], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#9bb3cc', 'line-width': width } });
    map.addLayer({ id: 'route-casing', type: 'line', source: 'routes', filter: ['all', ['==', ['get', 'active'], true], ['==', ['get', 'mode'], 'car']], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#0a5fc0', 'line-width': casingWidth } });
    map.addLayer({ id: 'route-main', type: 'line', source: 'routes', filter: ['all', ['==', ['get', 'active'], true], ['==', ['get', 'mode'], 'car']], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#2b9bff', 'line-width': width } });
    map.addSource('traffic', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'route-walk', type: 'line', source: 'routes', filter: ['all', ['==', ['get', 'active'], true], ['==', ['get', 'mode'], 'foot']], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#1a8cff', 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 4, 17, 9], 'line-dasharray': [0.1, 1.8] } });
    // v58: arrows along the active route (car)
    try {
      addArrowImage(map);
      // v59: own source, set once per route (the route line itself is redrawn on every GPS fix during a trip)
      map.addSource('route-arrows-src', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: 'route-arrows', type: 'symbol', source: 'route-arrows-src', minzoom: 12,
        layout: { 'symbol-placement': 'line', 'symbol-spacing': ['interpolate', ['linear'], ['zoom'], 12, 80, 18, 140], 'icon-image': 'kw-arrow', 'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.55, 16, 0.9, 19, 1.3], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map' } });
    } catch { /* arrows are only decoration */ }
    map.on('click', 'route-alt', (e) => handlers.onRouteClick?.(e.features?.[0]?.properties?.idx));
    map.on('mouseenter', 'route-alt', () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', 'route-alt', () => { map.getCanvas().style.cursor = ''; });
    // one clean label per place: Sorani (name:ckb) if the map has it — not name:ku, that is Latin-script Kurmanji —, otherwise the local name (no stacked English + Kurdish lines)
    const NAME = ['coalesce', ['get', 'name:ckb'], ['get', 'name'], ['get', 'name:ar'], ['get', 'name:en'], ['get', 'name:latin']];
    for (const layer of map.getStyle().layers || []) {
      if (layer.type !== 'symbol') continue;
      const tf = map.getLayoutProperty(layer.id, 'text-field');
      if (tf && JSON.stringify(tf).includes('name')) {
        try {
          map.setLayoutProperty(layer.id, 'text-field', NAME);
          map.setLayoutProperty(layer.id, 'text-font', ['Noto Sans Regular']);
        } catch { /* keep the original label */ }
      }
    }
    // v69: place names (shops, restaurants, mosques …) one zoom step earlier than the style shows them. The map
    // pieces already carry them from zoom 14; the style only showed the small ones from 17, the middle ones from 16
    // and the main ones from 15, so most names only came when zoomed in very close.
    const POI_MIN = { poi_r1: 14, poi_r7: 15, poi_r20: 16 };
    for (const [id, z] of Object.entries(POI_MIN)) {
      try { if (map.getLayer(id)) map.setLayerZoomRange(id, z, 24); } catch { /* the style has no such layer */ }
    }
    recolor(map, theme);
    relief();
    loaded = true;
    pending.splice(0).forEach((fn) => fn());
  });

  // user gestures stop the follow camera
  map.on('movestart', (e) => { if (e.originalEvent) handlers.onUserMove?.(); });
  map.on('moveend', () => { const c = map.getCenter(); handlers.onViewMove?.([c.lat, c.lng]); });
  // v58: internet came back: add the relief / 3D that was left out while offline
  const onOnline = () => whenReady(relief);
  if (typeof window !== 'undefined') window.addEventListener('online', onOnline);

  // v80: keep the drawing the same size as the map box. MapLibre skips the first size report of its own watcher,
  // so when the box changed size between the map's start and that first report (seen on iPhone: the home-screen app
  // starts in a small window and then grows), the map stayed small: a strip at the top, the rest plain grey, until
  // the next size change. Here every size change, return to the app and turn of the phone is checked, and the map is
  // resized only when the drawing and the box really differ.
  const fitBox = () => {
    if (map._removed) return;
    const box = map.getContainer(), cv = map.getCanvas();
    const w = box.clientWidth, h = box.clientHeight;
    if (!w || !h) return; // hidden for now
    if (Math.abs(cv.clientWidth - w) > 1 || Math.abs(cv.clientHeight - h) > 1) map.resize();
  };
  let fitFrame = 0;
  const fitSoon = () => { if (!fitFrame) fitFrame = requestAnimationFrame(() => { fitFrame = 0; fitBox(); }); };
  const fitTimers = [0, 150, 500, 1200, 3000].map((ms) => setTimeout(fitBox, ms));
  const fitTick = setInterval(() => { if (!document.hidden) fitBox(); }, 2000);
  let fitRo = null;
  if (typeof ResizeObserver !== 'undefined') { fitRo = new ResizeObserver(fitSoon); fitRo.observe(map.getContainer()); }
  const onVisible = () => { if (!document.hidden) { fitSoon(); setTimeout(fitBox, 400); } };
  const onTurn = () => { fitSoon(); setTimeout(fitBox, 300); setTimeout(fitBox, 900); };
  window.addEventListener('resize', fitSoon);
  window.addEventListener('orientationchange', onTurn);
  window.addEventListener('pageshow', onVisible);
  document.addEventListener('visibilitychange', onVisible);
  window.visualViewport?.addEventListener('resize', fitSoon);
  map.on('load', fitBox);
  map.on('idle', fitBox);
  const stopFit = () => {
    fitTimers.forEach(clearTimeout); clearInterval(fitTick); cancelAnimationFrame(fitFrame); fitRo?.disconnect();
    window.removeEventListener('resize', fitSoon);
    window.removeEventListener('orientationchange', onTurn);
    window.removeEventListener('pageshow', onVisible);
    document.removeEventListener('visibilitychange', onVisible);
    window.visualViewport?.removeEventListener('resize', fitSoon);
  };

  // long-press (touch) or right-click drops a pin
  let pressTimer = null;
  const cancelPress = () => { clearTimeout(pressTimer); pressTimer = null; };
  map.on('touchstart', (e) => {
    if (e.points?.length !== 1 && e.originalEvent?.touches?.length !== 1) return cancelPress();
    const at = e.lngLat;
    pressTimer = setTimeout(() => handlers.onLongPress?.([at.lat, at.lng]), 600);
  });
  ['touchend', 'touchcancel', 'touchmove', 'dragstart', 'zoomstart'].forEach((ev) => map.on(ev, cancelPress));
  map.on('contextmenu', (e) => handlers.onLongPress?.([e.lngLat.lat, e.lngLat.lng]));

  /* markers */
  let userMarker = null, userKind = null, destMarker = null, friendMarker = null;
  let routeLabels = [];
  let arrowsFor = null; // v59: the route the arrows were drawn for
  const reportMarkers = new Map(); // id -> marker (made only when it is first shown)
  // v63: only the reports in view are on the map. Each marker on the map is moved by hand on every frame
  // (hundreds of bumps and cameras around a city made the phone slow while the map moved).
  const reportData = new Map(); // id -> { r, html, popup }
  const MAX_SHOWN = 160;
  let focusReport = null;
  const showMarker = (id, d) => {
    let m = reportMarkers.get(id);
    if (!m) {
      m = new maplibregl.Marker({ element: el('kw-report-wrap', d.html), anchor: 'bottom' }).setLngLat(ll(d.r.pos));
      m._kwHtml = d.html; reportMarkers.set(id, m);
    } else if (m._kwHtml !== d.html) { m.getElement().innerHTML = d.html; m._kwHtml = d.html; }
    if (m._kwPop !== d.popup) {
      const cur = m.getPopup();
      if (cur) cur.setHTML(d.popup);
      else m.setPopup(new maplibregl.Popup({ offset: 30, closeButton: false, maxWidth: '240px' }).setHTML(d.popup));
      m._kwPop = d.popup;
    }
    if (!m._kwOn) { m.addTo(map); m._kwOn = true; }
    return m;
  };
  const hideMarker = (m) => { if (m._kwOn && !m.getPopup()?.isOpen()) { m.remove(); m._kwOn = false; } };
  const cullReports = () => {
    if (!reportData.size && !reportMarkers.size) return;
    let b; try { b = map.getBounds(); } catch { return; }
    const padY = (b.getNorth() - b.getSouth()) * 0.25, padX = (b.getEast() - b.getWest()) * 0.25;
    const s = b.getSouth() - padY, n = b.getNorth() + padY, w = b.getWest() - padX, e = b.getEast() + padX;
    const z = map.getZoom(); const c = map.getCenter();
    let pick = [];
    for (const [id, d] of reportData) {
      const [la, ln] = d.r.pos;
      if (id === focusReport || (la >= s && la <= n && ln >= w && ln <= e && (z >= 12.5 || d.r.type !== 'bump'))) pick.push(id);
    }
    if (pick.length > MAX_SHOWN) {
      const dist = (id) => { const [la, ln] = reportData.get(id).r.pos; return (la - c.lat) ** 2 + ((ln - c.lng) * Math.cos(c.lat * Math.PI / 180)) ** 2; };
      pick = pick.map((id) => [id, id === focusReport ? -1 : dist(id)]).sort((x, y) => x[1] - y[1]).slice(0, MAX_SHOWN).map((x) => x[0]);
    }
    const want = new Set(pick);
    for (const [id, m] of reportMarkers) if (!want.has(id)) hideMarker(m);
    for (const id of pick) showMarker(id, reportData.get(id));
  };
  let cullAt = 0, cullTimer = null;
  map.on('move', () => {
    const now = Date.now();
    if (now - cullAt > 450) { cullAt = now; cullReports(); }
    else if (!cullTimer) cullTimer = setTimeout(() => { cullTimer = null; cullAt = Date.now(); cullReports(); }, 460);
  });
  map.on('moveend', () => { cullAt = Date.now(); cullReports(); });

  return {
    map,
    getCenter: () => { const c = map.getCenter(); return [c.lat, c.lng]; },
    // the map point under a screen point (e.g. the red + while placing a report), whatever padding the map has
    pointAt(x, y) { const r = map.getContainer().getBoundingClientRect(); const c = map.unproject([x - r.left, y - r.top]); return [c.lat, c.lng]; },
    setTheme(t) { theme = t; whenReady(() => { recolor(map, t); if (satOn) applySat(true); relief(); }); },
    // v58: the 3D view (tilted camera, 3D buildings, mountains); off = the flat view of v57
    set3d(on) {
      view3d = !!on;
      whenReady(() => {
        relief();
        if (navOn) return;
        if (overview) map.easeTo({ pitch: on ? OVERVIEW_PITCH : 0, zoom: map.getZoom() + (on ? -OVERVIEW_ZOOM_OUT : OVERVIEW_ZOOM_OUT), duration: 700 });
        else map.easeTo({ pitch: on ? 55 : 0, duration: 700 });
      });
    },
    is3d: () => view3d,
    // aerial photos under the street names (Esri World Imagery), so every alley and house can be seen
    setSatellite(on) { satOn = on; whenReady(() => { applySat(on); relief(); }); },
    setUser(pos, heading, kind, vehicle = 'sedan') {
      if (!pos) return;
      const look = kind === 'car' ? `car-${vehicle}` : kind;
      if (!userMarker || userKind !== look) {
        userMarker?.remove();
        const svg = kind === 'car' ? vehicleSvg(vehicle, vehicle === 'truck' ? 78 : 66) : kind === 'foot' ? WALK_SVG : DOT_SVG;
        userMarker = new maplibregl.Marker({ element: el(`kw-me kw-me-${kind}`, svg), rotationAlignment: 'map', pitchAlignment: 'map' }).setLngLat(ll(pos)).addTo(map);
        userKind = look;
      }
      userMarker.setLngLat(ll(pos));
      userMarker.setRotation(heading || 0);
    },
    setDestination(pos) {
      destMarker?.remove(); destMarker = null;
      if (pos) destMarker = new maplibregl.Marker({ element: el('kw-dest', '<span></span>'), anchor: 'bottom' }).setLngLat(ll(pos)).addTo(map);
    },
    setRoutes(list, activeIdx, mode, trimFrom) {
      whenReady(() => {
        const features = list.map((r, i) => {
          let coords = r.coords;
          if (trimFrom && i === activeIdx) coords = [trimFrom.pos, ...r.coords.slice(trimFrom.index + 1)];
          return { type: 'Feature', properties: { idx: i, active: i === activeIdx, mode }, geometry: { type: 'LineString', coordinates: coords.map(ll) } };
        });
        if (!list.length) overview = false;
        map.getSource('routes')?.setData({ type: 'FeatureCollection', features });
        const act = mode === 'car' ? list[activeIdx] : null;
        if (act !== arrowsFor) {
          arrowsFor = act;
          map.getSource('route-arrows-src')?.setData({ type: 'FeatureCollection', features: act ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: act.coords.map(ll) } }] : [] });
        }
      });
    },
    // v58: a bubble on every route with its time; tap a bubble to pick that route
    setRouteLabels(items) {
      routeLabels.forEach((m) => m.remove()); routeLabels = [];
      (items || []).forEach((it) => {
        const d = el(`kw-rlabel ${it.active ? 'on' : ''} ${it.best ? 'best' : ''}`, `<b>${it.text}</b>${it.sub ? `<small>${it.sub}</small>` : ''}`);
        d.addEventListener('click', (e) => { e.stopPropagation(); handlers.onRouteClick?.(it.idx); });
        routeLabels.push(new maplibregl.Marker({ element: d, anchor: 'bottom' }).setLngLat(ll(it.pos)).addTo(map));
      });
    },
    setReports(list, render) {
      const keep = new Set(list.map((r) => r.id));
      for (const [id, m] of reportMarkers) if (!keep.has(id)) { m.remove(); reportMarkers.delete(id); }
      reportData.clear();
      // v46: a marker already shown only changes when its drawing or card text changed (an open card stays open)
      list.forEach((r) => { const { html, popup } = render(r); reportData.set(r.id, { r, html, popup }); });
      cullReports();
    },
    // red stretches of road where someone reported traffic
    setTraffic(lines) {
      whenReady(() => {
        if (!map.getLayer('traffic-line')) {
          map.addLayer({ id: 'traffic-glow', type: 'line', source: 'traffic', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#ff1f1f', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 10, 14, 18, 18, 34], 'line-blur': ['interpolate', ['linear'], ['zoom'], 10, 6, 18, 14], 'line-opacity': 0.45 } });
          map.addLayer({ id: 'traffic-casing', type: 'line', source: 'traffic', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#7f1d1d', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 5, 14, 9, 18, 18] } });
          map.addLayer({ id: 'traffic-line', type: 'line', source: 'traffic', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#ef2b2b', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3, 14, 6, 18, 13] } });
          map.addLayer({ id: 'traffic-dash', type: 'line', source: 'traffic', layout: { 'line-join': 'round', 'line-cap': 'butt' }, paint: { 'line-color': '#ffd1d1', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1, 14, 2, 18, 4], 'line-dasharray': [1, 3] } });
        }
        map.getSource('traffic')?.setData({ type: 'FeatureCollection', features: lines.filter((c) => c.length > 1).map((c) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: c.map(ll) } })) });
      });
    },
    closePopups() { focusReport = null; for (const m of reportMarkers.values()) if (m.getPopup()?.isOpen()) m.togglePopup(); },
    fitRoutes(list) {
      if (!list.length) return;
      let w = 180, s = 90, e = -180, n = -90;
      list.forEach((r) => r.coords.forEach(([la, ln]) => { w = Math.min(w, ln); e = Math.max(e, ln); s = Math.min(s, la); n = Math.max(n, la); }));
      const desktop = window.innerWidth >= 900;
      // v61: MapLibre adds the padding left over from the home or navigation camera to this one, which made
      // the routes overview tiny (or not move at all), so start from no padding
      map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
      // v61: keep the whole route above the routes card (it covers more than half of a phone screen)
      const H = window.innerHeight, sheet = !desktop && document.querySelector('.kw-sheet');
      const sh = sheet ? sheet.offsetHeight : 0; // its height, not its place: it is still sliding up now
      const below = sh > 0 && sh < H ? sh + 24 : Math.round(H * 0.46);
      let pad = { top: 110, bottom: desktop ? 60 : Math.min(below, H - 110 - 160), left: desktop ? 60 : 40, right: desktop ? 460 : 40 };
      // v81: a phone held sideways has the routes card at the right side, not at the bottom: keep the route left of it
      if (!desktop && window.matchMedia?.('(orientation: landscape) and (max-height: 520px)').matches) {
        const cw = sheet ? sheet.offsetWidth : 0;
        const W = window.innerWidth;
        pad = { top: 30, bottom: 30, left: 30, right: Math.min((cw > 0 && cw < W ? cw : Math.round(W * 0.48)) + 30, W - 30 - 160) };
      }
      const cam = map.cameraForBounds([[w, s], [e, n]], { padding: pad, bearing: 0, maxZoom: 17 });
      if (!cam) return;
      // v66: the padding stays on the map (not only for this move), so a later tilt (3D) turns around the middle
      // of the route, above the card, not around the middle of the screen
      const a = maplibregl.MercatorCoordinate.fromLngLat([w, s]), b = maplibregl.MercatorCoordinate.fromLngLat([e, n]);
      const mid = new maplibregl.MercatorCoordinate((a.x + b.x) / 2, (a.y + b.y) / 2).toLngLat();
      overview = true;
      map.easeTo({ center: mid, zoom: cam.zoom - (view3d ? OVERVIEW_ZOOM_OUT : 0), bearing: 0, pitch: view3d ? OVERVIEW_PITCH : 0, padding: pad, duration: 900 });
    },
    // navigation camera: heading-up, tilted, user in the lower part of the screen
    followNav(pos, heading, speedKmh, mode) {
      setNav(true);
      const h = map.getContainer().clientHeight;
      const zoom = mode === 'foot' ? 18 : speedKmh > 80 ? 15.6 : speedKmh > 45 ? 16.4 : 17.2;
      // v63: standing still: no new camera move (the map would redraw for nothing)
      const c = map.getCenter(), b = heading || map.getBearing();
      const moved = Math.hypot((c.lat - pos[0]) * 111320, (c.lng - pos[1]) * 111320 * Math.cos(pos[0] * Math.PI / 180));
      const turn = Math.abs(((b - map.getBearing() + 540) % 360) - 180);
      if (!map.isMoving() && moved < 1.5 && turn < 2 && Math.abs(map.getZoom() - zoom) < 0.05 && Math.abs(map.getPitch() - (view3d ? 62 : 58)) < 1) return;
      map.easeTo({ center: ll(pos), bearing: heading || map.getBearing(), pitch: view3d ? 62 : 58, zoom, padding: { top: Math.round(h * 0.42), bottom: 90, left: 0, right: 0 }, duration: 950, easing: (t) => t });
    },
    followFree(pos, zoom, bottom = 0) {
      setNav(false);
      map.easeTo({ center: ll(pos), zoom: Math.max(map.getZoom(), zoom || 15), pitch: view3d ? 55 : 0, bearing: 0, padding: { top: 0, bottom: Math.round(bottom), left: 0, right: 0 }, duration: 800 });
    },
    // admin list: go to a report and open its card
    openReport(id, pos) {
      overview = false;
      map.flyTo({ center: ll(pos), zoom: 17, pitch: 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 } });
      let tries = 0;
      const open = () => {
        let key = reportData.has(id) ? id : null;
        if (!key) { // the same place may be shown from another source (OSM / app list): take the closest one
          let best = 60;
          for (const [k, d] of reportData) { const p = d.r.pos; const dd = Math.hypot((p[0] - pos[0]) * 111320, (p[1] - pos[1]) * 111320 * Math.cos(pos[0] * Math.PI / 180)); if (dd < best) { best = dd; key = k; } }
        }
        if (key) { focusReport = key; const m = showMarker(key, reportData.get(key)); if (!m.getPopup()?.isOpen()) m.togglePopup(); return; }
        if (++tries < 20) setTimeout(open, 200);
      };
      map.once('moveend', () => setTimeout(open, 150));
    },
    flyTo(pos, zoom = 16) { overview = false; map.flyTo({ center: ll(pos), zoom, pitch: view3d ? 45 : 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 } }); },
    resetView() { setNav(false); map.easeTo({ pitch: view3d ? 55 : 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 600 }); },
    // v46: a friend's car (live trip link)
    setFriend(pos) {
      if (!pos) { friendMarker?.remove(); friendMarker = null; return; }
      if (!friendMarker) friendMarker = new maplibregl.Marker({ element: el('kw-friend', '<span>🚗</span>'), anchor: 'center' }).setLngLat(ll(pos)).addTo(map);
      else friendMarker.setLngLat(ll(pos));
    },
    // v46: addresses of the map pieces (tiles) along a route, for "save the map for this route"
    /**
     * v70: the road around a point, about `half` metres each way, taken from the map's own road pieces
     * (already on the phone, works without internet and at once). It follows the same road through
     * junctions (the straightest way on), and gives null when the point is not on a road shown at this zoom.
     */
    roadAround(p, half = 500) {
      if (!loaded || map.getZoom() < 12.5) return null; // zoomed far out the small streets are not in the pieces yet
      let src = null;
      try { for (const [id, s] of Object.entries(map.getStyle()?.sources || {})) if (s.type === 'vector') { src = id; break; } } catch { /* no style yet */ }
      if (!src) return null;
      let feats;
      try { feats = map.querySourceFeatures(src, { sourceLayer: 'transportation' }); } catch { return null; }
      const ROAD = /^(motorway|trunk|primary|secondary|tertiary|minor|service|busway)$/;
      const kx = Math.cos((p[0] * Math.PI) / 180) * 111320, ky = 110540;
      const lim = half + 300;
      const pieces = []; // { c: class, x: [], y: [] } in metres around p
      for (const f of feats || []) {
        const cls = f.properties?.class;
        if (!ROAD.test(cls || '') || f.properties?.brunnel === 'tunnel') continue;
        const g = f.geometry;
        const lines = g?.type === 'LineString' ? [g.coordinates] : g?.type === 'MultiLineString' ? g.coordinates : [];
        for (const l of lines) {
          const x = [], y = [];
          let near = false;
          for (const [lng, lat] of l) { const a = (lng - p[1]) * kx, b = (lat - p[0]) * ky; x.push(a); y.push(b); if (Math.abs(a) < lim && Math.abs(b) < lim) near = true; }
          if (near && x.length > 1) pieces.push({ c: cls, x, y });
        }
      }
      if (!pieces.length) return null;
      // closest point on any piece to (px, py); score adds a penalty for another class and for turning away from (hx, hy)
      const best = (px, py, maxD, cls, hx, hy) => {
        let out = null;
        for (const q of pieces) {
          for (let i = 0; i < q.x.length - 1; i++) {
            const ax = q.x[i], ay = q.y[i], dx = q.x[i + 1] - ax, dy = q.y[i + 1] - ay, len = Math.hypot(dx, dy);
            if (len < 0.5) continue;
            const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (len * len)));
            const cx = ax + dx * t, cy = ay + dy * t, d = Math.hypot(px - cx, py - cy);
            if (d > maxD) continue;
            let ux = dx / len, uy = dy / len, turn = 0;
            if (hx != null) { const dot = ux * hx + uy * hy; if (dot < 0) { ux = -ux; uy = -uy; } turn = (Math.acos(Math.min(1, Math.abs(dot))) * 180) / Math.PI; if (turn > 55) continue; }
            const score = d + (cls && q.c !== cls ? 8 : 0) + turn / 5;
            if (!out || score < out.score) out = { score, x: cx, y: cy, ux, uy, c: q.c };
          }
        }
        return out;
      };
      const start = best(0, 0, 40);
      if (!start) return null;
      const STEP = 15;
      const walk = (hx, hy) => {
        const pts = [];
        let x = start.x, y = start.y;
        for (let done = 0; done < half; done += STEP) {
          const nx = best(x + hx * STEP, y + hy * STEP, 12, start.c, hx, hy);
          if (!nx) break;
          // hardly moved (end of the road, or a loop back): stop
          if (Math.hypot(nx.x - x, nx.y - y) < STEP * 0.4) break;
          x = nx.x; y = nx.y; hx = nx.ux; hy = nx.uy;
          pts.push([y, x]);
        }
        return pts;
      };
      const fwd = walk(start.ux, start.uy), back = walk(-start.ux, -start.uy);
      const line = [...back.reverse(), [start.y, start.x], ...fwd].map(([b, a]) => [p[0] + b / ky, p[1] + a / kx]);
      return line.length > 2 ? line : null;
    },
    routeTileUrls(coords, zMin = 6, zMax = 14) {
      let tpl = null;
      for (const id of Object.keys(map.getStyle()?.sources || {})) {
        const src = map.getSource(id);
        if (src?.type === 'vector' && Array.isArray(src.tiles) && src.tiles[0]) { tpl = src.tiles[0]; break; }
      }
      if (!tpl) return [];
      const keys = new Set();
      const tileOf = (lat, lng, z) => {
        const n = 2 ** z;
        const x = Math.floor(((lng + 180) / 360) * n);
        const r = (lat * Math.PI) / 180;
        const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
        return [x, y];
      };
      // a point every ~250 m along the route
      const pts = [];
      for (let i = 0; i < coords.length; i++) {
        if (i === 0) { pts.push(coords[0]); continue; }
        const [a, b] = [coords[i - 1], coords[i]];
        const d = Math.hypot((b[0] - a[0]) * 111320, (b[1] - a[1]) * 111320 * Math.cos((a[0] * Math.PI) / 180));
        const parts = Math.max(1, Math.ceil(d / 250));
        for (let k = 1; k <= parts; k++) pts.push([a[0] + ((b[0] - a[0]) * k) / parts, a[1] + ((b[1] - a[1]) * k) / parts]);
      }
      // v52: OpenFreeMap allows at most 3,000 pieces in one download. The pieces right on the road come
      // first (every zoom), then the ones on both sides of the road at close zooms, as many as fit.
      for (let z = zMin; z <= zMax; z++) for (const [la, ln] of pts) { const [x, y] = tileOf(la, ln, z); keys.add(`${z}/${x}/${y}`); }
      for (let z = Math.max(12, zMin); z <= zMax; z++) {
        for (const [la, ln] of pts) {
          const [x, y] = tileOf(la, ln, z);
          for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) keys.add(`${z}/${x + dx}/${y + dy}`);
        }
      }
      return [...keys].slice(0, ROUTE_TILE_MAX).map((k) => { const [z, x, y] = k.split('/'); return tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y); });
    },
    destroy() { if (typeof window !== 'undefined') window.removeEventListener('online', onOnline); stopFit(); map.remove(); },
  };
}
