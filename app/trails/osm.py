"""Uvoz planinarskih staza iz OpenStreetMapa (Overpass API) u katalog (trails.Trail).

Relacija route=hiking ima više puteva (ways) u proizvoljnom smjeru; ovdje se slažu u jednu liniju:
od prvog puta, pa uvijek put čiji je kraj najbliži trenutnom kraju linije (po potrebi okrenut).
Sporedni dijelovi (alternativa, izlet, prilaz) se preskaču. Rupe između puteva > GAP_M se broje;
staza s previše rupa nije pouzdana ruta i ne ulazi u katalog.

Odgovor Overpassa je nepovjerljiv ulaz: uzimaju se samo brojevi u ispravnom opsegu i tekst
ograničene dužine bez kontrolnih znakova; ruta se na kraju provjerava istim pravilom kao ruta ture.
"""
import math
import re
import unicodedata

from terrain.stats import haversine_m
from tours.models import MAX_ROUTE_POINTS, validate_route

QUERY = ('[out:json][timeout:240];area["ISO3166-1"="BA"][admin_level=2]->.a;'
         'rel(area.a)["route"="hiking"];out geom;')
ATTRIBUTION = '© OpenStreetMap saradnici (ODbL)'
SKIP_ROLES = {'alternative', 'excursion', 'approach', 'connection', 'link', 'guidepost', 'start', 'stop'}
GAP_M = 200
MAX_GAP_SHARE = 0.10
MIN_GAP_ALLOWED_M = 1000
MIN_KM, MAX_KM = 1, 100
_CONTROL = re.compile(r'[\x00-\x1f\x7f​-‏‪-‮⁦-⁩]')


def clean_text(value, limit):
    if not isinstance(value, str):
        return ''
    return re.sub(r'\s+', ' ', _CONTROL.sub('', value)).strip()[:limit]


def fold(text):
    """Za pretragu: mala slova bez dijakritika (đ -> dj), pa „bjelasnica“ nađe „Bjelašnica“."""
    text = (text or '').lower().replace('đ', 'dj')
    return ''.join(c for c in unicodedata.normalize('NFKD', text) if not unicodedata.combining(c))


def _points(geometry):
    pts = []
    for p in geometry if isinstance(geometry, list) else []:
        lat, lon = (p.get('lat'), p.get('lon')) if isinstance(p, dict) else (None, None)
        if (isinstance(lat, (int, float)) and isinstance(lon, (int, float)) and not isinstance(lat, bool)
                and not isinstance(lon, bool) and -90 <= lat <= 90 and -180 <= lon <= 180):
            pts.append((float(lat), float(lon)))
    return pts


def chain(segments):
    """Slaže puteve u jednu liniju. -> (tačke, broj rupa, ukupna dužina rupa u m)."""
    segs = [s for s in segments if len(s) >= 2]
    if not segs:
        return [], 0, 0.0
    cur, rest = list(segs[0]), segs[1:]
    if rest:   # smjer prvog puta: prema drugom
        n = rest[0]
        if min(haversine_m(cur[0], n[0]), haversine_m(cur[0], n[-1])) < \
                min(haversine_m(cur[-1], n[0]), haversine_m(cur[-1], n[-1])):
            cur.reverse()
    gaps, gap_m = 0, 0.0
    while rest:
        best = None
        for i, s in enumerate(rest):
            for rev, pt in ((False, s[0]), (True, s[-1])):
                d = haversine_m(cur[-1], pt)
                if best is None or d < best[0]:
                    best = (d, i, rev)
        d, i, rev = best
        s = rest.pop(i)
        if rev:
            s = s[::-1]
        if d > GAP_M:
            gaps += 1
            gap_m += d
        cur.extend(s[1:] if d < 1 else s)
    return cur, gaps, gap_m


def _perp(p, a, b):
    dx, dy = b[1] - a[1], b[0] - a[0]
    length = math.hypot(dx, dy) or 1e-12
    return abs(dy * (p[1] - a[1]) - dx * (p[0] - a[0])) / length


def _dp(pts, tol):
    """Douglas-Peucker bez rekurzije (duge staze imaju hiljade tačaka)."""
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        i, j = stack.pop()
        best, idx = 0.0, None
        for k in range(i + 1, j):
            d = _perp(pts[k], pts[i], pts[j])
            if d > best:
                best, idx = d, k
        if idx is not None and best > tol:
            keep[idx] = True
            stack += [(i, idx), (idx, j)]
    return [p for p, k in zip(pts, keep) if k]


def simplify(pts, limit=MAX_ROUTE_POINTS):
    out, tol = pts, 0.00001
    while len(out) > limit and tol < 1:
        out = _dp(pts, tol)
        tol *= 2
    return out[:limit]


def parse_relation(el):
    """Element Overpassa -> dict za Trail, ili (None, razlog)."""
    tags = el.get('tags') if isinstance(el.get('tags'), dict) else {}
    osm_id = el.get('id')
    if el.get('type') != 'relation' or not isinstance(osm_id, int) or isinstance(osm_id, bool) or osm_id <= 0:
        return None, 'nije relacija'
    name = clean_text(tags.get('name:bs') or tags.get('name'), 150)
    if not name:
        return None, 'bez imena'
    segs = [_points(m.get('geometry')) for m in el.get('members', []) if isinstance(m, dict)
            and m.get('type') == 'way' and m.get('role', '') not in SKIP_ROLES]
    line, gaps, gap_m = chain(segs)
    if len(line) < 2:
        return None, 'bez geometrije'
    length_m = sum(haversine_m(a, b) for a, b in zip(line, line[1:]))
    km = length_m / 1000
    if not MIN_KM <= km <= MAX_KM:
        return None, 'kraća od 1 km ili duža od 100 km'
    if gap_m > max(MIN_GAP_ALLOWED_M, MAX_GAP_SHARE * length_m):
        return None, 'previše rupa između dijelova'
    route = [[round(a, 6), round(b, 6)] for a, b in simplify(line)]
    validate_route(route)
    row = {
        'osm_id': osm_id, 'name': name, 'ref': clean_text(tags.get('ref'), 40),
        'network': clean_text(tags.get('network'), 10), 'operator': clean_text(tags.get('operator'), 150),
        'from_name': clean_text(tags.get('from'), 100), 'to_name': clean_text(tags.get('to'), 100),
        'route': route, 'length_km': round(km, 1),
    }
    row['search_text'] = fold(' '.join(row[k] for k in ('name', 'ref', 'from_name', 'to_name', 'operator')))[:600]
    return row, None
