// From the dengi-kurdi app (Barzan Jamal): turns Sorani text, numbers and Latin names into the voice model's letters.
// Turns ordinary Sorani text into the letters the voice model knows.
(function (G) {
  const VOC = {' ':1,'.':2,'،':3,'؟':4,'!':5,':':6,'ئ':7,'ا':8,'ب':9,'ت':10,'ث':11,'ج':12,'ح':13,'خ':14,'د':15,'ر':16,'ز':17,'س':18,'ش':19,'ص':20,'ظ':21,'ع':22,'غ':23,'ف':24,'ق':25,'ل':26,'م':27,'ن':28,'ه':29,'و':30,'پ':31,'چ':32,'ڕ':33,'ژ':34,'ڤ':35,'ک':36,'گ':37,'ڵ':38,'ۆ':39,'ی':40,'ێ':41,'ە':42};
  const BLANK = 43;
  const ONES = ['سفر','یەک','دوو','سێ','چوار','پێنج','شەش','حەوت','هەشت','نۆ','دە','یازدە','دوازدە','سێزدە','چواردە','پازدە','شازدە','حەڤدە','هەژدە','نۆزدە'];
  const TENS = ['','','بیست','سی','چل','پەنجا','شەست','حەفتا','هەشتا','نەوەد'];
  function num(n) {
    if (n < 20) return ONES[n];
    if (n < 100) return TENS[n / 10 | 0] + (n % 10 ? ' و ' + ONES[n % 10] : '');
    for (const [v, w] of [[1e12,'تریلیۆن'],[1e9,'ملیار'],[1e6,'ملیۆن'],[1e3,'هەزار'],[100,'سەد']]) if (n >= v) {
      const q = Math.floor(n / v), r = n % v;
      return (q === 1 && v <= 1e3 ? '' : num(q) + ' ') + w + (r ? ' و ' + num(r) : '');
    }
  }
  const spell = s => [...s].map(d => ONES[+d]).join(' ');
  function digits(s) { // a whole run of digits
    if (/^0\d{9,10}$/.test(s)) { // phone: 0770 146 95 91
      const p = [s.slice(0, 4), s.slice(4, 7), s.slice(7, 9), s.slice(9)].filter(Boolean);
      return p.map(x => { const z = x.match(/^0*/)[0].length, r = x.slice(z); return [...Array(z).fill('سفر'), r && num(+r)].filter(Boolean).join(' '); }).join('، ');
    }
    if (s.length > 15 || (s.length > 1 && s[0] === '0')) return spell(s);
    return num(+s);
  }
  const amount = s => {
    const [a, b] = s.split('.');
    return digits(a) + (b ? ' پۆینت ' + (b[0] === '0' ? spell(b) : digits(b)) : '');
  };
  const UNITS = {'کم':'کیلۆمەتر','کگم':'کیلۆگرام','کگ':'کیلۆگرام','سم':'سانتیمەتر','ملم':'میلیمەتر','km':'کیلۆمەتر','kg':'کیلۆگرام','cm':'سانتیمەتر','mm':'میلیمەتر','m':'مەتر','د.ع':'دیناری عێراقی','IQD':'دیناری عێراقی','USD':'دۆلار'};
  const LAT2 = {sh:'ش',ch:'چ',gh:'غ',kh:'خ',th:'س',ph:'ف',oo:'وو',ee:'ی',ou:'وو',ck:'ک',qu:'کو'};
  const LAT1 = {a:'ا',b:'ب',c:'ک',d:'د',e:'ێ',f:'ف',g:'گ',h:'ه',i:'ی',j:'ج',k:'ک',l:'ل',m:'م',n:'ن',o:'ۆ',p:'پ',q:'ق',r:'ر',s:'س',t:'ت',u:'و',v:'ڤ',w:'و',x:'کس',y:'ی',z:'ز','ê':'ێ','î':'ی','û':'وو','ç':'چ','ş':'ش'};
  const NAMES = {A:'ئەی',B:'بی',C:'سی',D:'دی',E:'ئی',F:'ئێف',G:'جی',H:'ئێچ',I:'ئای',J:'جەی',K:'کەی',L:'ئێڵ',M:'ئێم',N:'ئێن',O:'ئۆ',P:'پی',Q:'کیو',R:'ئاڕ',S:'ئێس',T:'تی',U:'یو',V:'ڤی',W:'دەبڵیو',X:'ئێکس',Y:'وای',Z:'زێد'};
  function latin(w) {
    if (/^[A-Z]{1,5}$/.test(w)) return [...w].map(c => NAMES[c]).join(' ');
    w = w.toLowerCase().replace(/(..)e$/, '$1');
    const o = w.replace(/sh|ch|gh|kh|th|ph|oo|ee|ou|ck|qu/g, m => LAT2[m]).replace(/[a-zêîûçş]/g, c => LAT1[c]);
    return /^[اێۆیو]/.test(o) && !/^[yw]/.test(w) ? 'ئ' + o : o;
  }
  function letters(s) {
    return s.normalize('NFC').replace(/ه\u200c/g, 'ە').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff\u0640\u064b-\u065f\u0670]/g, '')
      .replace(/[يىېے]/g, 'ی').replace(/ك/g, 'ک').replace(/[ھہ]/g, 'ه').replace(/ة/g, 'ە').replace(/آ/g, 'ئا').replace(/[أإٱ]/g, 'ئ').replace(/ؤ/g, 'ئو').replace(/ء/g, 'ئ')
      .replace(/ط/g, 'ت').replace(/[ضذ]/g, 'ز').replace(/[٠-٩]/g, d => d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, d => d.charCodeAt(0) - 0x6f0)
      .replace(/٪/g, '%').replace(/٫/g, '.').replace(/٬/g, ',');
  }
  function clean(s, dict) {
    s = letters(s);
    for (const [a, b] of dict || []) s = s.split(letters(a)).join(letters(b));
    s = s.replace(/https?:\/\/\S+/g, ' بەستەر ').replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
    const N = '\\d+(?:\\.\\d+)?';
    s = s.replace(/\b0\d{3}[ -]\d{3}[ -]?\d{2}[ -]?\d{2}(?!\d)/g, m => m.replace(/\D/g, ''));
    s = s.replace(/(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/g, (m, a, b, c) => num(+a) + '، ' + num(+b) + '، ' + num(+c))
      .replace(/(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})(?!\d)/g, (m, a, b, c) => num(+c) + '، ' + num(+b) + '، ' + num(+a))
      .replace(/(\d{1,2}):(\d{2})(?!\d)/g, (m, h, n) => num(+h) + (+n === 0 ? '' : +n === 30 ? ' و نیو' : ' و ' + num(+n) + ' خولەک'))
      .replace(/(^|[^\d.])([1-9]\d{0,5})\s*[-–]\s*(?=[1-9])/g, (m, x, a) => x + num(+a) + ' بۆ ')
      .replace(new RegExp('(?:لە\\s+)?(?:%\\s*(' + N + ')|(' + N + ')\\s*%)', 'g'), (m, a, b) => 'لە سەدا ' + amount(a || b))
      .replace(new RegExp('\\$\\s*(' + N + ')|(' + N + ')\\s*\\$', 'g'), (m, a, b) => amount(a || b) + ' دۆلار')
      .replace(new RegExp('(' + N + ')\\s*(کم|کگم|کگ|سم|ملم|km|kg|cm|mm|m|د\\.ع|IQD|USD)(?![\\p{L}])', 'gu'), (m, a, u) => amount(a) + ' ' + UNITS[u])
      .replace(new RegExp('(' + N + ')(\\p{L}?)', 'gu'), (m, a, x) => { const w = amount(a); return w + (x === 'ە' && /[ێی]$/.test(w) ? 'ی' : '') + x; });
    s = s.replace(/&/g, ' و ').replace(/@/g, ' ئات ').replace(/[A-Za-zêîûçşÊÎÛÇŞ]+/g, latin)
      .replace(/\?/g, '؟').replace(/[,;؛]/g, '،').replace(/…|\.{2,}/g, '.').replace(/\s[-–—]\s/g, '، ')
      .replace(/([بپتجچحخدرڕزژسشصعغفڤقکگلڵمن])ه(?=$|[\s.،؟!:])/g, '$1ە');
    return [...s].map(c => VOC[c] ? c : ' ').join('').replace(/\s+/g, ' ').replace(/ ([.،؟!:])/g, '$1').replace(/([.،؟!:])[.،؟!:]+/g, '$1').trim();
  }
  // -> [{line, name, text, raw}] short pieces, each spoken in one go
  function split(input, dict) {
    const out = [];
    input.split(/\n/).forEach((raw, line) => {
      let name = '';
      const m = raw.match(/^\s*([A-Za-z0-9_-]{1,60})\s*=\s*(.+)$/);
      if (m) { name = m[1]; raw = m[2]; }
      const t = clean(raw, dict);
      if (!/[ء-ۿ]/.test(t.replace(/[،؟]/g, ''))) return;
      for (let p of t.match(/[^.!؟]+[.!؟]*/g) || []) {
        p = p.trim();
        while (p.length > 170) {
          let k = p.lastIndexOf('،', 160); if (k < 50) k = p.lastIndexOf(' ', 150); if (k < 1) k = 150;
          out.push({ line, name, text: p.slice(0, k + 1).trim() }); p = p.slice(k + 1).trim();
        }
        if (/[^\s.،؟!:]/.test(p)) out.push({ line, name, text: /[.!؟]$/.test(p) ? p : p.replace(/[،:]$/, '') + '.' });
      }
    });
    return out;
  }
  const ids = t => { const a = [BLANK]; for (const c of t) if (VOC[c]) a.push(VOC[c], BLANK); return a; };
  G.Norm = { clean, split, ids, num };
})(typeof self !== 'undefined' ? self : globalThis);
