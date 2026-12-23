// v87: making voice search (ElevenLabs, /api/stt) find the right place more often.
// 1. words the recogniser is told to expect (sent with each recording, "keyterms")
// 2. the heard text is cleaned: Arabic letters to Kurdish ones, punctuation and "take me to …" words removed
// 3. near misses: names that sound almost the same are offered ("مەبەستت … بوو؟")

// cities, towns and well-known places of the Kurdistan Region and Iraq, and kinds of places
export const PLACE_TERMS = [
  'هەولێر', 'سلێمانی', 'دهۆک', 'کەرکووک', 'هەڵەبجە', 'ڕانیە', 'کۆیە', 'چەمچەماڵ', 'دووکان', 'زاخۆ',
  'ئاکرێ', 'سۆران', 'شەقڵاوە', 'ڕەواندز', 'کەلار', 'پێنجوێن', 'قەڵادزێ', 'خانەقین', 'کفری', 'دەربەندیخان',
  'سەیدسادق', 'چۆمان', 'مەخموور', 'ئامێدی', 'سێمێل', 'حاجی ئۆمەران', 'بەردەڕەش', 'پیرەمەگروون', 'تەقتەق', 'دیانا',
  'خەلەکان', 'بازیان', 'عەربەت', 'سەنگاو', 'قەرەداغ', 'شارباژێڕ', 'ماوەت', 'بەغدا', 'مووسڵ', 'بەسرە',
  'نەجەف', 'کەربەلا', 'تکریت', 'بەعقووبە', 'ڕەمادی', 'ئەنبار', 'دیالە', 'سامەڕا', 'هەڵەبجەی تازە', 'بنەسڵاوە',
  'عەینکاوە', 'شەقامی سالم', 'شەقامی مەولەوی', 'سەرچنار', 'ئازادی', 'بەختیاری', 'ڕاپەڕین', 'سەرا', 'قەڵای هەولێر', 'پارکی سامی عەبدولڕەحمان',
  'بەردەرکی سەرا', 'سەرای سلێمانی', 'بازاڕی سلێمانی', 'شەقامی سەهۆڵەکە', 'گردی سەیوان', 'پارکی هەواری شار', 'پارکی شاندەر', 'باخی گشتی', 'نەخۆشخانەی فێرکاری', 'گەراجی سلێمانی',
  'پارکی ئازادی', 'فڕۆکەخانەی هەولێر', 'فڕۆکەخانەی سلێمانی', 'بازاڕی گەورە', 'فیملی مۆڵ', 'ماجیدی مۆڵ', 'سیتی سێنتەر', 'زانکۆی سەلاحەددین', 'زانکۆی سلێمانی', 'زانکۆی دهۆک',
];
// kinds of places: told to the recogniser, but never offered as "did you mean"
export const KIND_TERMS = [
  'نەخۆشخانە', 'دەرمانخانە', 'بەنزینخانە', 'چێشتخانە', 'مزگەوت', 'بانک', 'پارکینگ', 'زانکۆ', 'قوتابخانە', 'بازاڕ',
  'فڕۆکەخانە', 'گەراج', 'پارک', 'مۆڵ', 'هۆتێل', 'شەقام', 'گەڕەک', 'قەڵا', 'کافێ', 'سوپەرمارکێت',
];

// what ElevenLabs refuses inside a keyterm, and its size limits (50 characters, 5 words)
const okTerm = (t) => {
  const s = String(t || '').replace(/[<>{}[\]\\]/g, '').replace(/\s+/g, ' ').trim();
  return s.length >= 2 && s.length <= 50 && s.split(' ').length <= 5 ? s : '';
};
// the person's own names (home, work, favourites, recent places) go first: they are the likeliest
export function userTerms(list, max = 25) {
  const out = [];
  for (const t of list) { const s = okTerm(t); if (s && !out.includes(s)) out.push(s); if (out.length >= max) break; }
  return out;
}

const AR_TO_KU = [[/ي/g, 'ی'], [/ى/g, 'ی'], [/ك/g, 'ک'], [/ة/g, 'ە'], [/ؤ/g, 'ۆ'], [/أ|إ|آ/g, 'ا'], [/ـ/g, '']];
// the words people say around a place name: "take me to …", "where is …", "I want to go to …"
const LEAD = /^(?:(?:من|ئەز)\s+)?(?:(?:دە|ئە)مەو(?:ێت|ێ|ی)\s+)?(?:(?:بمبە|بمبەرە|بڕۆ|بچم|بچمە|بڕۆم|بڕۆین|بچین|گەڕان|بگەڕێ|بدۆزەرەوە|ڕێگا|ڕێگای|ڕێنمایی|نیشانم بدە)\s+)*(?:بۆ|بەرەو|تا)\s+/;
const TAIL = /\s+(?:لە\s+کوێیە|لە\s+کوێ\s+یە|کوێیە|کوا|کوانێ|دەکەوێتە\s+کوێ|بدۆزەرەوە|نیشان\s+بدە|بگەڕێ|بڕۆین|بچین)$/;
export function cleanHeard(text) {
  let s = String(text || '').normalize('NFC');
  for (const [a, b] of AR_TO_KU) s = s.replace(a, b);
  s = s.replace(/[\u064B-\u065F\u0670]/g, '') // Arabic vowel marks
    .replace(/[.,،؛;:!?؟"'«»()[\]…]/g, ' ').replace(/\s+/g, ' ').trim();
  // a final ه after a letter is the Kurdish ە (Arabic spelling "شەقڵاوه")
  s = s.replace(/([\u0600-\u06FF])ه(?=\s|$)/g, '$1ە');
  for (let i = 0; i < 2; i++) { const t = s.replace(LEAD, '').replace(TAIL, '').trim(); if (t.length >= 2) s = t; }
  return s;
}

// compare by sound: letters that are often mixed up when heard count as the same
const SOUND = [[/[ڕر]/g, 'ر'], [/[ڵل]/g, 'ل'], [/[ێیى]/g, 'ی'], [/[ۆوۊ]/g, 'و'], [/[ەهھ]/g, 'ه'], [/[ئءأا]/g, 'ا'], [/[ثسص]/g, 'س'], [/[ذزضظ]/g, 'ز'], [/[تط]/g, 'ت'], [/[حه]/g, 'ه'], [/[قک]/g, 'ک'], [/[غخ]/g, 'خ'], [/[ڤف]/g, 'ف'], [/[پب]/g, 'ب'], [/[چج]/g, 'ج'], [/[ژش]/g, 'ش'], [/[عا]/g, 'ا']];
const sound = (t) => { let s = cleanHeard(t).replace(/\s+/g, ''); for (const [a, b] of SOUND) s = s.replace(a, b); return s; };
function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m || !n) return m || n;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
// how alike two names sound, 0..1
export function alike(a, b) {
  const x = sound(a), y = sound(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  return 1 - lev(x, y) / Math.max(x.length, y.length);
}
// names that sound almost like what was heard (best first), for "مەبەستت … بوو؟"
export function closeNames(heard, names, max = 3, min = 0.62) {
  const h = cleanHeard(heard);
  if (h.length < 2) return [];
  const words = h.split(' ');
  const seen = new Set(), out = [];
  for (const n of names) {
    const name = okTerm(n);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    if (cleanHeard(name) === h) return []; // heard exactly a known name: nothing to correct
    const sn = sound(name), sh = sound(h);
    if (sn.length < sh.length && sh.includes(sn)) continue; // only a part of what was said ("پارک" in "پارکی ئازادی")
    let s = alike(h, name);
    // one word of a longer sentence ("ئەو شوێنەی هەولیر") against a one-word name
    if (words.length > 1 && !name.includes(' ')) for (const w of words) if (w.length >= 3) s = Math.max(s, alike(w, name) - 0.1);
    if (s >= min) out.push({ name, s }); // 1 = sounds the same but is spelled another way ("هەولیر" → "هەولێر")
  }
  return out.sort((a, b) => b.s - a.s).slice(0, max);
}

// v87: ElevenLabs often writes Kurdish in Latin letters ("Ber derdki sere", "Parki Azadi"). Turn Kurdish Latin
// (Hawar letters, and the plain English-like spellings) into Sorani letters, so the search looks for the Kurdish name.
const LAT_PAIRS = [
  ['sh', 'ش'], ['ch', 'چ'], ['kh', 'خ'], ['gh', 'غ'], ['zh', 'ژ'], ['rr', 'ڕ'], ['ll', 'ڵ'], ['ee', 'ی'], ['oo', 'وو'],
];
const LAT_ONE = {
  b: 'ب', c: 'ج', ç: 'چ', d: 'د', f: 'ف', g: 'گ', h: 'ه', ḧ: 'ح', x: 'خ', j: 'ج', k: 'ک', l: 'ل', ł: 'ڵ', m: 'م', n: 'n',
  p: 'پ', q: 'ق', r: 'ر', ř: 'ڕ', s: 'س', ş: 'ش', t: 'ت', v: 'ڤ', w: 'و', y: 'ی', z: 'ز', ẍ: 'غ',
  a: 'ا', e: 'ە', ê: 'ێ', é: 'ێ', i: '', î: 'ی', o: 'ۆ', u: 'و', û: 'وو', ö: 'ۆ', ü: 'و',
};
LAT_ONE.n = 'ن';
const VOWEL_START = { a: 'ئا', e: 'ئە', ê: 'ئێ', é: 'ئێ', i: 'ئی', î: 'ئی', o: 'ئۆ', u: 'ئو', û: 'ئوو', ö: 'ئۆ', ü: 'ئو' };
export const isLatinOnly = (t) => /[a-zçşêîûéöüł]/i.test(t) && !/[\u0600-\u06FF]/.test(t);
export function latinToSorani(text) {
  return String(text || '').toLowerCase().replace(/[^a-zçşêîûéöüłřḧẍ\s'-]/g, ' ').split(/[\s-]+/).filter(Boolean).map((w) => {
    let out = '', i = 0;
    w = w.replace(/'/g, '');
    if (VOWEL_START[w[0]]) { out = VOWEL_START[w[0]]; i = 1; } else if (w[0] === 'r') { out = 'ڕ'; i = 1; }
    while (i < w.length) {
      const two = w.slice(i, i + 2);
      const pair = LAT_PAIRS.find(([a]) => a === two);
      if (pair) { out += pair[1]; i += 2; continue; }
      const c = w[i];
      // "i" is mostly not written in Sorani, but a final "i" is the ی of "پارکی", "ئازادی"
      out += c === 'i' ? (i === w.length - 1 ? 'ی' : '') : (LAT_ONE[c] ?? '');
      i++;
    }
    return out.replace(/ا$/, 'ا').replace(/ە+/g, 'ە');
  }).join(' ').trim();
}

// v89: the «نابینا» mode: "یەکەم / دووەم / سێیەم" (or 1, 2, 3; also as ElevenLabs writes them in Latin) picks one
// of the places that were just read out. Only a short answer counts, so a search for "سێ شەقام" is still a search.
const PICKS = [
  /^(?:ئەوەی\s+)?(?:یەکەم(?:ین)?|یەک|١|1|yekem(?:in)?|yek|yekê|first|one)(?:\s+یان)?$/i,
  /^(?:ئەوەی\s+)?(?:دووەم(?:ین)?|دوەم|دوو|٢|2|duwem|dûyem|duyem|duem|dû|du|second|two)$/i,
  /^(?:ئەوەی\s+)?(?:سێیەم(?:ین)?|سێهەم|سێ|٣|3|sêyem|seyem|sêhem|sê|se|third|three)$/i,
];
export const PICK_WORDS = ['یەکەم', 'دووەم', 'سێیەم'];
export function pickIndex(text) {
  const t = cleanHeard(String(text || '')).replace(/[.,،]/g, '').trim();
  if (!t || t.split(' ').length > 2) return -1;
  return PICKS.findIndex((re) => re.test(t));
}
