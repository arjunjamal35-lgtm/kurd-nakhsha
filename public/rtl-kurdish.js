/* Kurd Nakhsha — Arabic/Kurdish text shaping for map labels (MapLibre RTL text plugin).
   Written for this app: joins Sorani letters (including ێ ڵ ە ڕ, which have no Unicode
   presentation forms) and orders right-to-left text. Loaded by MapLibre inside its workers. */
(function () {
  var T = {"1569": [65152, null, null, null], "1570": [65153, 65154, null, null], "1571": [65155, 65156, null, null], "1572": [65157, 65158, null, null], "1573": [65159, 65160, null, null], "1574": [65161, 65162, 65163, 65164], "1575": [65165, 65166, null, null], "1576": [65167, 65168, 65169, 65170], "1577": [65171, 65172, null, null], "1578": [65173, 65174, 65175, 65176], "1579": [65177, 65178, 65179, 65180], "1580": [65181, 65182, 65183, 65184], "1581": [65185, 65186, 65187, 65188], "1582": [65189, 65190, 65191, 65192], "1583": [65193, 65194, null, null], "1584": [65195, 65196, null, null], "1585": [65197, 65198, null, null], "1586": [65199, 65200, null, null], "1587": [65201, 65202, 65203, 65204], "1588": [65205, 65206, 65207, 65208], "1589": [65209, 65210, 65211, 65212], "1590": [65213, 65214, 65215, 65216], "1591": [65217, 65218, 65219, 65220], "1592": [65221, 65222, 65223, 65224], "1593": [65225, 65226, 65227, 65228], "1594": [65229, 65230, 65231, 65232], "1601": [65233, 65234, 65235, 65236], "1602": [65237, 65238, 65239, 65240], "1603": [65241, 65242, 65243, 65244], "1604": [65245, 65246, 65247, 65248], "1605": [65249, 65250, 65251, 65252], "1606": [65253, 65254, 65255, 65256], "1607": [65257, 65258, 65259, 65260], "1608": [65261, 65262, null, null], "1609": [65263, 65264, 64488, 64489], "1610": [65265, 65266, 65267, 65268], "1649": [64336, 64337, null, null], "1655": [64477, null, null, null], "1657": [64358, 64359, 64360, 64361], "1658": [64350, 64351, 64352, 64353], "1659": [64338, 64339, 64340, 64341], "1662": [64342, 64343, 64344, 64345], "1663": [64354, 64355, 64356, 64357], "1664": [64346, 64347, 64348, 64349], "1667": [64374, 64375, 64376, 64377], "1668": [64370, 64371, 64372, 64373], "1670": [64378, 64379, 64380, 64381], "1671": [64382, 64383, 64384, 64385], "1672": [64392, 64393, null, null], "1676": [64388, 64389, null, null], "1677": [64386, 64387, null, null], "1678": [64390, 64391, null, null], "1681": [64396, 64397, null, null], "1685": [65197, 65198, null, null], "1688": [64394, 64395, null, null], "1700": [64362, 64363, 64364, 64365], "1702": [64366, 64367, 64368, 64369], "1705": [64398, 64399, 64400, 64401], "1709": [64467, 64468, 64469, 64470], "1711": [64402, 64403, 64404, 64405], "1713": [64410, 64411, 64412, 64413], "1715": [64406, 64407, 64408, 64409], "1717": [65245, 65246, 65247, 65248], "1722": [64414, 64415, null, null], "1723": [64416, 64417, 64418, 64419], "1726": [64426, 64427, 64428, 64429], "1728": [64420, 64421, null, null], "1729": [64422, 64423, 64424, 64425], "1733": [64480, 64481, null, null], "1734": [64473, 64474, null, null], "1735": [64471, 64472, null, null], "1736": [64475, 64476, null, null], "1737": [64482, 64483, null, null], "1739": [64478, 64479, null, null], "1740": [64508, 64509, 64510, 64511], "1742": [64508, 64509, 64510, 64511], "1744": [64484, 64485, 64486, 64487], "1746": [64430, 64431, null, null], "1747": [64432, 64433, null, null], "1749": [65257, 65258, null, null]}; // codepoint -> [isolated, final, initial, medial]
  var LAM_ALEF = { 0x0622: [0xFEF5, 0xFEF6], 0x0623: [0xFEF7, 0xFEF8], 0x0625: [0xFEF9, 0xFEFA], 0x0627: [0xFEFB, 0xFEFC] };
  function isMark(c) { return (c >= 0x064B && c <= 0x065F) || c === 0x0670 || (c >= 0x06D6 && c <= 0x06ED); }
  function forms(c) { return T[c]; }
  function joinsLeft(c) { var f = T[c]; return !!(f && f[2]); }     // can connect to the following letter
  function joinsRight(c) { return !!T[c] || c === 0x0640; }          // can connect to the previous letter

  function applyArabicShaping(s) {
    var cps = Array.from(s).map(function (ch) { return ch.codePointAt(0); });
    var out = [];
    for (var i = 0; i < cps.length; i++) {
      var c = cps[i];
      if (!T[c]) { out.push(c); continue; }
      // previous / next real letters (skip vowel marks)
      var p = i - 1; while (p >= 0 && isMark(cps[p])) p--;
      var n = i + 1; while (n < cps.length && isMark(cps[n])) n++;
      var prevJoins = p >= 0 && (joinsLeft(cps[p]) || cps[p] === 0x0640);
      // lam + alef ligature
      if ((c === 0x0644 || c === 0x06B5) && n < cps.length && LAM_ALEF[cps[n]]) {
        out.push(LAM_ALEF[cps[n]][prevJoins ? 1 : 0]);
        for (var k = i + 1; k < n; k++) out.push(cps[k]);
        i = n; continue;
      }
      var nextJoins = n < cps.length && joinsRight(cps[n]) && joinsLeft(c);
      var f = forms(c), g;
      if (prevJoins && nextJoins) g = f[3] || f[1] || f[0];
      else if (prevJoins) g = f[1] || f[0];
      else if (nextJoins) g = f[2] || f[0];
      else g = f[0];
      out.push(g || c);
    }
    return String.fromCodePoint.apply(null, out);
  }

  // ---- simple bidi: enough for map labels (Kurdish/Arabic with Latin words and numbers) ----
  function cls(ch) {
    var c = ch.codePointAt(0);
    // v74: Arabic-Indic digits (٠-٩ and ۰-۹) are numbers, read left to right: "٦٠" was drawn as "٠٦"
    if ((c >= 0x0660 && c <= 0x0669) || (c >= 0x06F0 && c <= 0x06F9)) return 'L';
    if ((c >= 0x0590 && c <= 0x08FF) || (c >= 0xFB1D && c <= 0xFEFC)) return 'R';
    if (/[0-9A-Za-zÀ-ɏͰ-ϿЀ-ӿ]/.test(ch)) return 'L';
    return 'N';
  }
  var MIRROR = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<', '«': '»', '»': '«' };
  function visual(line) {
    var chars = Array.from(line);
    if (!chars.length) return line;
    var k = chars.map(cls);
    var base = 'L';
    for (var i = 0; i < k.length; i++) if (k[i] !== 'N') { base = k[i]; break; }
    if (base === 'L' && k.indexOf('R') < 0) return line;
    // neutrals take the direction of their strong neighbours when both agree, else the base direction
    for (i = 0; i < k.length; i++) {
      if (k[i] !== 'N') continue;
      var a = i - 1; while (a >= 0 && k[a] === 'N') a--;
      var b = i + 1; while (b < k.length && k[b] === 'N') b++;
      var left = a >= 0 ? k[a] : base, right = b < k.length ? k[b] : base;
      k[i] = left === right ? left : base;
    }
    // runs
    var runs = [], cur = { d: k[0], s: [] };
    for (i = 0; i < chars.length; i++) {
      if (k[i] !== cur.d) { runs.push(cur); cur = { d: k[i], s: [] }; }
      cur.s.push(chars[i]);
    }
    runs.push(cur);
    runs.forEach(function (r) { if (r.d === 'R') r.s = r.s.reverse().map(function (ch) { return MIRROR[ch] || ch; }); });
    if (base === 'R') runs.reverse();
    return runs.map(function (r) { return r.s.join(''); }).join('');
  }
  function splitLines(input, breaks) {
    var lines = [], start = 0;
    (breaks || []).forEach(function (b) { lines.push(input.slice(start, b)); start = b; });
    lines.push(input.slice(start));
    return lines;
  }
  function processBidirectionalText(input, lineBreakPoints) {
    return splitLines(input, lineBreakPoints).map(visual);
  }
  function processStyledBidirectionalText(text, sectionIndex, lineBreakPoints) {
    // keep section ids with their characters while reordering
    var res = [], start = 0, breaks = (lineBreakPoints || []).concat([text.length]);
    breaks.forEach(function (b) {
      var seg = text.slice(start, b), idx = sectionIndex.slice(start, b);
      var tagged = Array.from(seg).map(function (ch, i) { return String.fromCharCode(0xE000 + i) ; });
      // order by visual(): reorder index list the same way as the characters
      var vis = visual(seg);
      if (vis === seg) { res.push([seg, idx]); start = b; return; }
      var order = [], used = {};
      // map each visual char back to a source position (left to right, first unused match)
      Array.from(vis).forEach(function (ch) {
        var m = MIRROR[ch];
        for (var j = 0; j < seg.length; j++) if (!used[j] && (seg[j] === ch || seg[j] === m)) { used[j] = 1; order.push(idx[j]); return; }
        order.push(idx[0]);
      });
      res.push([vis, order]);
      start = b;
    });
    return res;
  }
  var plugin = { applyArabicShaping: applyArabicShaping, processBidirectionalText: processBidirectionalText, processStyledBidirectionalText: processStyledBidirectionalText };
  if (typeof self !== 'undefined' && typeof self.registerRTLTextPlugin === 'function') self.registerRTLTextPlugin(plugin);
  if (typeof module !== 'undefined') module.exports = plugin;
})();
