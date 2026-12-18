# Kurd Nakhsha (کورد نەخشە) — v0.3

Kurdish Sorani (RTL) driving navigation web app for Kurdistan & Iraq.

## New in v0.3
- MapLibre GL vector map (OpenFreeMap tiles, no API key) with custom road colours, light/dark
- Heading-up 3D navigation camera that follows the car, auto-recenters 7 s after you touch the map
- Car icon while driving, walking icon on foot; car + walking routes with a mode switch
- Position snapped to the route for smooth movement; screen kept awake during navigation
- Voice search (mic) where the browser supports it

## What's in this version
- Full-screen map (CARTO Voyager / Dark tiles on OpenStreetMap data), auto night mode
- "Where to?" search with live autocomplete (Photon, Nominatim fallback), biased to Iraq and your location
- Long-press (or right-click) on the map to drop a pin and get its address
- Home / Work shortcuts and recent destinations (saved on the device)
- Up to 3 alternative routes with time, distance and arrival clock (OSRM)
- Turn-by-turn navigation: green instruction banner with turn arrow + distance, "then" hint,
  speedometer, ETA / remaining time / remaining distance, follow-camera with heading arrow,
  recenter button, automatic re-routing when you leave the route, arrival screen
- Voice prompts (browser speech; Kurdish voices are rare, so it falls back to Persian/Arabic voices)
- Report button: traffic, police, crash, hazard, closure, camera — each with sub-types.
  Reports show on the map, warn you when they are ahead on your route, can be confirmed
  ("still there") or removed, and expire automatically
- "Test" drive mode that simulates driving the selected route (for desktop testing without GPS)
- Installable PWA (manifest + icons), mobile-first with a desktop side-panel layout

## Run locally
```bash
npm install
npm run dev
```

## Deploy to Vercel
Framework preset: Vite · Build command: `npm run build` · Output directory: `dist`.
GPS only works on HTTPS (Vercel is fine) or localhost.

## Limitations
- Reports are stored only in the browser (localStorage). To share them between users,
  connect a backend (e.g. Supabase table + realtime subscription) in `submitReport` and the `reports` state.
- No live traffic speeds; routing uses the public OSRM demo server and search uses public
  Photon/Nominatim servers — fine for testing, use your own/paid providers before a public launch.
