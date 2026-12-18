// v54: everything said on a trip, worked out ahead of time, for the Android side of the app (KnNav).
// When the screen is locked, Android may pause the map page; KnNav then speaks these prompts itself from
// the phone's GPS. The rules are the same as the page's own (main.jsx, "progress, voice, off-route, arrival").
import { snapToLine } from './geo.js';

// the place of the turn, as the page keys what it has already said
export const stepKey = (route, st, i) => (st.maneuver?.location ? `${st.maneuver.location[0].toFixed(4)},${st.maneuver.location[1].toFixed(4)}` : `${route.id}-${i}`);

const CHIME_OF = (type) => (type === 'camera' ? 'camera' : type === 'bump' ? 'bump' : 'default');

/**
 * route: { id, mode, coords [[lat,lng]], cum, distance, steps:[{along, maneuver}] }
 * opts: { cfg (MODES[mode]), ladder (distances usable now), distKey, maneuverKeys, said (ids already said),
 *         along (where the car is now), reports (live reports), alerted (ids already warned about) }
 * Returns { prompts, hazards }, each item { id, at, until?, keys, covers?, chime? }.
 */
export function buildNavPlan(route, { cfg, ladder, distKey, maneuverKeys, said = {}, along = 0, reports = [], alerted = {} }) {
  const prompts = [];
  const steps = route.steps || [];
  const car = route.mode === 'car';
  const add = (p) => { if (!said[p.id] && p.at + (p.until ?? 60) >= along) prompts.push(p); };
  for (let i = 1; i < steps.length; i++) {
    const next = steps[i];
    const key = stepKey(route, next, i);
    if (next.maneuver?.type === 'arrive') { // one calm prompt near the end; "you have arrived" is said on arrival
      const lead = car ? 400 : 80;
      add({ id: key + 'a', at: Math.max(0, next.along - lead), until: Math.min(lead, next.along), keys: ['arrive_soon'] });
      continue;
    }
    // the page picks "after N metres" once, when this turn becomes the next one (just after the turn before)
    const before = i === 1 ? 0 : steps[i - 1].along + 5;
    const seg = next.along - before;
    const t = ladder.find((x) => x <= seg + 15) || 0;
    const near = cfg.near;
    const after = steps[i + 1];
    const chain = after && after.maneuver?.type !== 'arrive' && after.along - next.along < 200;
    // first prompt: "after 300 m, turn left" (only while still more than 1.6 × near from the turn)
    if (t && t + 12 > near * 1.6) {
      add({ id: key + 'f', at: next.along - (t + 12), until: t + 12 - near * 1.6, keys: [distKey(t), ...maneuverKeys(next)], covers: t <= 150 ? [key + 'n'] : [] });
    }
    // at the turn: "turn left" (…"then turn right" when the next turn follows within 200 m)
    add({
      id: key + 'n', at: next.along - near, until: near - 5,
      keys: [...maneuverKeys(next), ...(chain ? ['then', ...maneuverKeys(after)] : [])],
      covers: chain ? [stepKey(route, after, i + 1) + 'f'] : [],
    });
  }
  // (the first turn may already be said when the trip started: it is then in `said`)
  const hazards = [];
  let lastBump = -1e9;
  const seen = new Set();
  for (const rep of reports) {
    if (!rep || !rep.pos || alerted[rep.id]) continue;
    const rs = snapToLine(rep.pos, route.coords, route.cum, 0);
    if (rs.dist >= 35 || rs.along <= along) continue;
    const id = 'h:' + rep.id;
    if (seen.has(id)) continue;
    seen.add(id);
    hazards.push({ id, at: rs.along, keys: [`alert_${rep.type}`], chime: CHIME_OF(rep.type), type: rep.type });
  }
  hazards.sort((a, b) => a.at - b.at);
  // several bumps in a row: one bell is enough (as the page does)
  const out = [];
  for (const h of hazards) {
    if (h.type === 'bump') { if (h.at - lastBump < 250) continue; lastBump = h.at; }
    delete h.type;
    out.push(h);
  }
  return { prompts, hazards: out };
}

/** Ids KnNav said while the page was hidden, put back where the page keeps them. */
export function markSpoken(ids, spoken, alerted) {
  for (const id of ids || []) {
    if (typeof id !== 'string') continue;
    if (id.startsWith('h:')) alerted[id.slice(2)] = 1;
    else spoken[id] = 1;
  }
}
