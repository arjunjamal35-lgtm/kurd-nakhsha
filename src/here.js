// v99: the name of the area the user is in (the bar at the top of the home screen).
// address: what Nominatim answers. The smallest named area comes first; a street is never given as an area.
export const areaOf = (a = {}) => a.neighbourhood || a.quarter || a.suburb || a.city_district || '';
export const cityOf = (a = {}) => a.city || a.town || a.village || a.municipality || '';
export const HERE_STEP = 150;     // metres: look the name up again after this much
export const HERE_GAP = 15000;    // ms: never ask more often than this
export const HERE_EXACT = 150;    // metres: a GPS fix worse than this names only the city
// last: { pos, t, ok, exact } of the last question, or null
export function shouldAskHere(last, dist, acc, now) {
  if (!last) return true;
  if (now - last.t < HERE_GAP) return false;
  const exact = acc == null || acc <= HERE_EXACT;
  if (!last.ok) return true;
  if (!last.exact && exact) return true; // the first fix was a rough one (a phone mast): ask again now that it is exact
  if (last.exact && !exact) return dist > 2000; // a rough fix does not replace an exact name nearby
  return dist >= (exact ? HERE_STEP : 1000);
}
export function hereText(a, acc) {
  const exact = acc == null || acc <= HERE_EXACT;
  const parts = [exact ? areaOf(a) : '', cityOf(a)].filter(Boolean);
  return parts.filter((x, i) => parts.indexOf(x) === i).join('، ');
}
