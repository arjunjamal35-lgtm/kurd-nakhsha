# Kurd Nakhsha (کورد نەخشە)

Kurdish Sorani (RTL) driving navigation for Kurdistan and Iraq: a web app (Vercel) and an Android app (Capacitor).

- Map: MapLibre GL with OpenFreeMap tiles; satellite (Esri) and 3D view
- Search: Photon / Nominatim (through `/api/geo` when blocked), Kurdish, Arabic and Latin names
- Routes: OSRM (FOSSGIS), Valhalla for trucks and extra choices; up to 3 routes, the best picked from live reports
- Turn-by-turn voice in Sorani from recorded clips (`public/voice/`, list in `VOICE-LIST.txt`), Android voice as fallback
- Shared live reports, cameras, bumps, checkpoints and waiting times (Firebase Firestore, rules in `firestore.rules`)
- Speed limits from OpenStreetMap, speed warnings, cameras and bumps for all of Iraq (`/api/hazards`)
- Android app: GPS and voice with the screen locked (KnNav, KnAudio), full offline map, routing and search of Iraq (KnOffline)

Each version's changes are in `V<number>.md`. Publish with `kn` (scripts/kn.sh) from Termux.
