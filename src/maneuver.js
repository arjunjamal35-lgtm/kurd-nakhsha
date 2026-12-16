// Turn OSRM steps into Sorani instructions + an icon key
const BASE = { left: 'چەپ', 'slight left': 'چەپ', 'sharp left': 'چەپ', right: 'ڕاست', 'slight right': 'ڕاست', 'sharp right': 'ڕاست' };
const ordinal = ['', 'یەکەم', 'دووەم', 'سێیەم', 'چوارەم', 'پێنجەم', 'شەشەم'];

// keep names like "217-40" or "Malik Mahmud St" in their own reading direction inside Sorani text
const iso = (t) => `⁨${t}⁩`;

export function iconKey(step) {
  const { type, modifier } = step.maneuver || {};
  if (type === 'arrive') return 'arrive';
  if (type === 'roundabout' || type === 'rotary' || type === 'roundabout turn') return 'roundabout';
  if (modifier === 'uturn') return 'uturn';
  if (modifier === 'left' || modifier === 'sharp left') return 'left';
  if (modifier === 'right' || modifier === 'sharp right') return 'right';
  if (modifier === 'slight left') return 'slight-left';
  if (modifier === 'slight right') return 'slight-right';
  return 'straight';
}

export function streetName(step) {
  return step?.name || step?.ref || '';
}

function turnPhrase(mod) {
  const s = BASE[mod];
  if (mod === 'uturn') return 'بگەڕێوە دواوە';
  if (!s || mod === 'straight') return 'ڕاستەوخۆ بڕۆ';
  if (mod.startsWith('slight')) return `کەمێک بەرەو ${s} بڕۆ`;
  if (mod.startsWith('sharp')) return `بە توندی پێچ بکەرەوە بۆ ${s}`;
  return `پێچ بکەرەوە بۆ ${s}`;
}

export function instruction(step) {
  const m = step.maneuver || {};
  const mod = m.modifier || '';
  const road = streetName(step);
  const onto = road ? ` بەرەو ${iso(road)}` : '';
  switch (m.type) {
    case 'depart': return road ? `بە ${iso(road)} دا بڕۆ` : 'دەست بە ڕۆیشتن بکە';
    case 'arrive': return 'گەیشتیتە شوێنی مەبەست';
    case 'roundabout':
    case 'rotary':
    case 'roundabout turn': {
      const n = m.exit && m.exit < ordinal.length ? ordinal[m.exit] : m.exit ? `ژمارە ${String(m.exit).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d])}` : '';
      return n ? `لە فلکەکە دەرچەی ${n} بگرە${onto}` : `بچۆ ناو فلکەکە${onto}`;
    }
    case 'merge': return `تێکەڵی ڕێگاکە ببە${onto}`;
    case 'on ramp': return `${BASE[mod] ? `لای ${BASE[mod]} بگرە و ` : ''}بچۆ سەر ڕێگای خێرا${onto}`;
    case 'off ramp':
      if (mod === 'left' || mod === 'right' || mod.startsWith('sharp')) return `${turnPhrase(mod)}${onto}`;
      return `${BASE[mod] ? `لای ${BASE[mod]} بگرە و ` : ''}لە ڕێگا سەرەکییەکە دەربچۆ${onto}`;
    case 'fork': return `لە دووڕیانەکە لای ${BASE[mod] || 'ڕاست'} بگرە${onto}`;
    case 'end of road': return `لە کۆتایی ڕێگاکە پێچ بکەرەوە بۆ ${BASE[mod] || 'ڕاست'}${onto}`;
    case 'continue':
    case 'new name':
      if (mod === 'uturn') return 'بگەڕێوە دواوە';
      if (mod && mod !== 'straight') return `${turnPhrase(mod)}${onto}`;
      return road ? `بەردەوام بە لەسەر ${iso(road)}` : 'بەردەوام بە';
    default:
      return `${turnPhrase(mod)}${onto}`;
  }
}
