#!/usr/bin/env python3
"""v53: the list of place names for search without internet (Android app only).

Run by .github/workflows/iraq-map.yml once a month:
    python3 scripts/offline/places.py iraq.osm.pbf places.tsv

One line per place:  kind \t lat \t lon \t name \t name:ckb \t name:ar \t name:en \t near \t key
- kind: city, town, village, suburb, neighbourhood, hamlet, locality, road, fuel, hospital, pharmacy,
        food, bank, mosque, parking, shop, poi
- near: the town or city it is in (for the second line in the search results)
- key:  the names written the same simple way, "n1|n2#s1|s2". norm() and skel() here must stay letter
        for letter the same as norm() and skel() in android-app/native/KnOffline.java, which reads the file.
Needs pyosmium:  pip install osmium
"""
import math
import sys
import unicodedata

import osmium

# ---------- the same rules as KnOffline.java ----------
_NORM = {}
for c in '\u064A\u0649\u06CC\u06CE':
    _NORM[c] = '\u06CC'
for c in '\u0643\u06A9':
    _NORM[c] = '\u06A9'
for c in '\u0647\u06D5\u0629\u06BE\u06C0':
    _NORM[c] = '\u0647'
for c in '\u0648\u06C6\u0624\u06CA':
    _NORM[c] = '\u0648'
for c in '\u0623\u0625\u0622\u0671':
    _NORM[c] = '\u0627'
_NORM['\u06B5'] = '\u0644'
_NORM['\u0695'] = '\u0631'
_NORM['\u06A4'] = '\u0641'
for c in '\u0626\u0621\u0640\u200C\u200D\u200E\u200F':
    _NORM[c] = ''
for i in range(10):
    _NORM[chr(0x0660 + i)] = str(i)
    _NORM[chr(0x06F0 + i)] = str(i)


def _java_lower(s):
    # Java's toLowerCase(Locale.ROOT) and Python's lower() agree for the letters used in Iraq
    return s.lower()


def norm(s):
    if not s:
        return ''
    b = ''.join(_NORM.get(c, c) for c in _java_lower(s))
    t = unicodedata.normalize('NFD', b)
    out = []
    space = True
    for c in t:
        o = ord(c)
        if 0x0300 <= o <= 0x036F or 0x064B <= o <= 0x065F or o == 0x0670:
            continue
        if c.isalpha() or unicodedata.category(c) == 'Nd':
            out.append(c)
            space = False
        elif not space:
            out.append(' ')
            space = True
    return ''.join(out).strip()


_LAT = {
    '\u0627': 'a', '\u0622': 'a', '\u0623': 'a', '\u0625': 'i', '\u0628': 'b', '\u067E': 'p', '\u062A': 't',
    '\u062B': 's', '\u062C': 'j', '\u0686': 'ch', '\u062D': 'h', '\u062E': 'kh', '\u062F': 'd', '\u0630': 'z',
    '\u0631': 'r', '\u0695': 'r', '\u0632': 'z', '\u0698': 'zh', '\u0633': 's', '\u0634': 'sh', '\u0635': 's',
    '\u0636': 'z', '\u0637': 't', '\u0638': 'z', '\u0639': '', '\u063A': 'gh', '\u0641': 'f', '\u06A4': 'v',
    '\u0642': 'q', '\u06A9': 'k', '\u0643': 'k', '\u06AF': 'g', '\u0644': 'l', '\u06B5': 'l', '\u0645': 'm',
    '\u0646': 'n', '\u0647': 'h', '\u06D5': 'a', '\u0629': 'a', '\u0648': 'w', '\u06C6': 'o', '\u06CC': 'i',
    '\u064A': 'i', '\u0649': 'a', '\u06CE': 'e', '\u0626': '', '\u0621': '',
}


def _java_space(c):
    # Character.isWhitespace in Java
    return c in ' \t\n\x0b\x0c\r\x1c\x1d\x1e\x1f' or (unicodedata.category(c) in ('Zs', 'Zl', 'Zp') and c not in '\u00a0\u2007\u202f')


def skel(s):
    if not s:
        return ''
    b = []
    for c in _java_lower(s):
        if '\u0600' <= c <= '\u06FF':
            b.append(_LAT.get(c, ''))
        elif _java_space(c):
            b.append(' ')
        else:
            b.append(c)
    t = unicodedata.normalize('NFD', ''.join(b))
    out = []
    for c in t:
        keep = c == ' ' or '0' <= c <= '9' or ('a' <= c <= 'z' and c not in 'aeiouyw')
        if not keep:
            continue
        if out and out[-1] == c:
            continue
        out.append(c)
    return ''.join(out).strip()


def key(names):
    ns, ss = [], []
    for n in names:
        a, b = norm(n), skel(n)
        if a and a not in ns:
            ns.append(a)
        if b and b not in ss:
            ss.append(b)
    return '|'.join(ns) + '#' + '|'.join(ss)


# ---------- reading OpenStreetMap ----------
PLACES = {'city', 'town', 'village', 'suburb', 'neighbourhood', 'hamlet', 'locality', 'quarter'}
ROADS = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street',
         'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link', 'service', 'pedestrian'}


def kind_of(t):
    p = t.get('place')
    if p in PLACES:
        return 'neighbourhood' if p == 'quarter' else p
    a = t.get('amenity')
    if a == 'fuel':
        return 'fuel'
    if a in ('hospital', 'clinic', 'doctors') or t.get('healthcare') in ('hospital', 'clinic'):
        return 'hospital'
    if a == 'pharmacy' or t.get('healthcare') == 'pharmacy':
        return 'pharmacy'
    if a in ('restaurant', 'fast_food', 'cafe'):
        return 'food'
    if a in ('bank', 'atm', 'bureau_de_change'):
        return 'bank'
    if a == 'place_of_worship' and t.get('religion') == 'muslim':
        return 'mosque'
    if a == 'parking':
        return 'parking'
    if t.get('shop'):
        return 'shop'
    if a or t.get('tourism') or t.get('leisure') or t.get('office') or t.get('historic') or t.get('aeroway') in ('aerodrome', 'terminal') \
            or t.get('railway') == 'station' or t.get('public_transport') == 'station' or t.get('craft') or t.get('man_made') == 'tower' \
            or t.get('building') in ('university', 'hospital', 'school', 'hotel', 'mosque', 'stadium', 'commercial', 'retail', 'public', 'government'):
        return 'poi'
    if t.get('highway') in ROADS:
        return 'road'
    return None


def clean(s):
    return ' '.join((s or '').replace('\t', ' ').replace('\n', ' ').replace('#', ' ').replace('|', ' ').split())[:80]


class Reader(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.rows = []
        self.seen_roads = set()

    def add(self, tags, lat, lon):
        t = {k: v for k, v in tags}
        k = kind_of(t)
        if not k:
            return
        ckb = clean(t.get('name:ckb') or t.get('name:ku-Arab'))
        ar = clean(t.get('name:ar'))
        en = clean(t.get('name:en'))
        name = clean(t.get('name'))
        ku = clean(t.get('name:ku'))
        shown = ckb or name or ar or en or ku
        if not shown:
            return
        if k == 'road':
            # one line for each street name in each area of about 2 km, not one for every piece of it
            cell = (norm(shown), round(lat * 50), round(lon * 50))
            if cell in self.seen_roads:
                return
            self.seen_roads.add(cell)
        names = [n for n in (shown, name, ckb, ar, en, ku) if n]
        self.rows.append([k, round(lat, 6), round(lon, 6), shown, ckb, ar, en, '', key(names)])

    def node(self, n):
        if n.tags and n.location.valid():
            self.add(n.tags, n.location.lat, n.location.lon)

    def way(self, w):
        if not w.tags or 'name' not in w.tags and 'name:ckb' not in w.tags and 'name:ar' not in w.tags and 'name:en' not in w.tags:
            return
        pts = [(n.lat, n.lon) for n in w.nodes if n.location.valid()]
        if not pts:
            return
        if w.tags.get('highway'):
            lat, lon = pts[len(pts) // 2]  # a point on the street itself
        else:
            lat = sum(p[0] for p in pts) / len(pts)
            lon = sum(p[1] for p in pts) / len(pts)
        self.add(w.tags, lat, lon)


def add_near(rows):
    """the town or city each place is in, from the nearest one"""
    grid = {}
    for r in rows:
        if r[0] in ('city', 'town', 'village'):
            grid.setdefault((int(r[1] * 10), int(r[2] * 10)), []).append(r)
    reach = {'city': 25.0, 'town': 12.0, 'village': 4.0}
    weight = {'city': 0.5, 'town': 0.8, 'village': 1.0}
    for r in rows:
        if r[0] in ('city', 'town'):
            continue
        gy, gx = int(r[1] * 10), int(r[2] * 10)
        best, bd = None, 1e9
        for dy in (-3, -2, -1, 0, 1, 2, 3):
            for dx in (-3, -2, -1, 0, 1, 2, 3):
                for c in grid.get((gy + dy, gx + dx), ()):
                    if c is r:
                        continue
                    d = math.hypot((c[1] - r[1]) * 111.0, (c[2] - r[2]) * 111.0 * math.cos(math.radians(r[1])))
                    if d <= reach[c[0]] and d * weight[c[0]] < bd:
                        best, bd = c, d * weight[c[0]]
        if best is not None:
            r[7] = best[3]


def main(src, out):
    h = Reader()
    h.apply_file(src, locations=True)
    rows = h.rows
    add_near(rows)
    order = {'city': 0, 'town': 1, 'suburb': 2, 'village': 3}
    rows.sort(key=lambda r: (order.get(r[0], 9), r[3]))
    with open(out, 'w', encoding='utf-8', newline='\n') as f:
        for r in rows:
            f.write('\t'.join(str(x) for x in r) + '\n')
    print(f'{len(rows)} places written to {out}')


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit('usage: places.py iraq.osm.pbf places.tsv')
    main(sys.argv[1], sys.argv[2])
