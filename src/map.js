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

const el = (cls, html) => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d; };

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

/* ---------- the map object ---------- */
export function createMap(container, center, handlers) {
  const map = new maplibregl.Map({
    // v52: inside the Android app, once the map of Iraq is on the phone, the style comes through it (works without internet)
    container, style: offlineStyleUrl(maplibregl) || STYLE, center: ll(center), zoom: 13, maxPitch: 65,
    attributionControl: false, fadeDuration: 150,
  });
  applySat = makeApplySat(map);

  let theme = 'light';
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
    recolor(map, theme);
    loaded = true;
    pending.splice(0).forEach((fn) => fn());
  });

  // user gestures stop the follow camera
  map.on('movestart', (e) => { if (e.originalEvent) handlers.onUserMove?.(); });
  map.on('moveend', () => { const c = map.getCenter(); handlers.onViewMove?.([c.lat, c.lng]); });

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
  const reportMarkers = new Map();

  return {
    map,
    getCenter: () => { const c = map.getCenter(); return [c.lat, c.lng]; },
    // the map point under a screen point (e.g. the red + while placing a report), whatever padding the map has
    pointAt(x, y) { const r = map.getContainer().getBoundingClientRect(); const c = map.unproject([x - r.left, y - r.top]); return [c.lat, c.lng]; },
    setTheme(t) { theme = t; whenReady(() => { recolor(map, t); if (satOn) applySat(true); }); },
    // aerial photos under the street names (Esri World Imagery), so every alley and house can be seen
    setSatellite(on) { satOn = on; whenReady(() => applySat(on)); },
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
        map.getSource('routes')?.setData({ type: 'FeatureCollection', features });
      });
    },
    setReports(list, render) {
      const keep = new Set(list.map((r) => r.id));
      for (const [id, m] of reportMarkers) if (!keep.has(id)) { m.remove(); reportMarkers.delete(id); }
      list.forEach((r) => {
        const { html, popup } = render(r);
        let m = reportMarkers.get(r.id);
        if (!m) {
          m = new maplibregl.Marker({ element: el('kw-report-wrap', html), anchor: 'bottom' }).setLngLat(ll(r.pos)).addTo(map);
          m._kwHtml = html;
          reportMarkers.set(r.id, m);
        } else if (m._kwHtml !== html) { // e.g. a camera's speed limit was changed: redraw it now
          m.getElement().innerHTML = html; m._kwHtml = html;
        }
        // v46: only touch the card when its text changed, and keep an open card open
        if (m._kwPop !== popup) {
          const cur = m.getPopup();
          if (cur) cur.setHTML(popup);
          else m.setPopup(new maplibregl.Popup({ offset: 30, closeButton: false, maxWidth: '240px' }).setHTML(popup));
          m._kwPop = popup;
        }
      });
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
    closePopups() { for (const m of reportMarkers.values()) if (m.getPopup()?.isOpen()) m.togglePopup(); },
    fitRoutes(list) {
      if (!list.length) return;
      let w = 180, s = 90, e = -180, n = -90;
      list.forEach((r) => r.coords.forEach(([la, ln]) => { w = Math.min(w, ln); e = Math.max(e, ln); s = Math.min(s, la); n = Math.max(n, la); }));
      const desktop = window.innerWidth >= 900;
      map.fitBounds([[w, s], [e, n]], { padding: { top: 110, bottom: desktop ? 60 : Math.round(window.innerHeight * 0.46), left: desktop ? 60 : 40, right: desktop ? 460 : 40 }, bearing: 0, pitch: 0, duration: 900, maxZoom: 17 });
    },
    // navigation camera: heading-up, tilted, user in the lower part of the screen
    followNav(pos, heading, speedKmh, mode) {
      const h = map.getContainer().clientHeight;
      const zoom = mode === 'foot' ? 18 : speedKmh > 80 ? 15.6 : speedKmh > 45 ? 16.4 : 17.2;
      map.easeTo({ center: ll(pos), bearing: heading || map.getBearing(), pitch: 58, zoom, padding: { top: Math.round(h * 0.42), bottom: 90, left: 0, right: 0 }, duration: 950, easing: (t) => t });
    },
    followFree(pos, zoom, bottom = 0) {
      map.easeTo({ center: ll(pos), zoom: Math.max(map.getZoom(), zoom || 15), pitch: 0, bearing: 0, padding: { top: 0, bottom: Math.round(bottom), left: 0, right: 0 }, duration: 800 });
    },
    // admin list: go to a report and open its card
    openReport(id, pos) {
      map.flyTo({ center: ll(pos), zoom: 17, pitch: 0, bearing: 0 });
      let tries = 0;
      const open = () => {
        let m = reportMarkers.get(id);
        if (!m) { // the same place may be shown from another source (OSM / app list): take the closest marker
          let best = 60;
          for (const mk of reportMarkers.values()) { const p = mk.getLngLat(); const d = Math.hypot((p.lat - pos[0]) * 111320, (p.lng - pos[1]) * 111320 * Math.cos(pos[0] * Math.PI / 180)); if (d < best) { best = d; m = mk; } }
        }
        if (m) { if (!m.getPopup()?.isOpen()) m.togglePopup(); return; }
        if (++tries < 20) setTimeout(open, 200);
      };
      map.once('moveend', () => setTimeout(open, 150));
    },
    flyTo(pos, zoom = 16) { map.flyTo({ center: ll(pos), zoom, pitch: 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 } }); },
    resetView() { map.easeTo({ pitch: 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 600 }); },
    set3D(enabled) {
      whenReady(() => {
        const pitch = enabled ? 52 : 0;
        map.easeTo({ pitch, bearing: enabled ? (map.getBearing() || 0) : 0, duration: 650 });
        // Extrude mapped buildings where the offline/online style contains building polygons.
        const styleLayers = map.getStyle()?.layers || [];
        const building = styleLayers.find((l) => l.type === 'fill' && /building/i.test(l.id));
        if (enabled && building && !map.getLayer('kw-3d-buildings')) {
          try { map.addLayer({ id: 'kw-3d-buildings', source: building.source, 'source-layer': building['source-layer'], type: 'fill-extrusion', minzoom: 14, filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-extrusion-color': '#9aa9ba', 'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14, 0, 16, ['to-number', ['coalesce', ['get', 'render_height'], ['get', 'height'], 10]]], 'fill-extrusion-base': ['to-number', ['coalesce', ['get', 'render_min_height'], 0]], 'fill-extrusion-opacity': 0.82 } }, building.id); } catch { /* styles without vector building source still get the tilted 3D camera */ }
        } else if (!enabled && map.getLayer('kw-3d-buildings')) map.removeLayer('kw-3d-buildings');
      });
    },
    // v46: a friend's car (live trip link)
    setFriend(pos) {
      if (!pos) { friendMarker?.remove(); friendMarker = null; return; }
      if (!friendMarker) friendMarker = new maplibregl.Marker({ element: el('kw-friend', '<span>🚗</span>'), anchor: 'center' }).setLngLat(ll(pos)).addTo(map);
      else friendMarker.setLngLat(ll(pos));
    },
    // v46: addresses of the map pieces (tiles) along a route, for "save the map for this route"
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
    destroy() { map.remove(); },
  };
}
