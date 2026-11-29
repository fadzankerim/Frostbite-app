"""Proračun podataka o ruti: dužina, uspon, spust, najviša i najniža tačka, najstrmiji dio,
profil visine i procjena trajanja.

- Ruta se uzorkuje na svakih ~STEP_M metara (linearno između tačaka), pa se visine čitaju iz DEM-a.
- Visine se izglade kliznim prosjekom, a uspon i spust broje s pragom (histereza THRESHOLD_M):
  bez toga šum DEM-a i GPS-a naduva uspon za 30-50 %.
- Trajanje (hodanje bez pauza) po DIN 33466: 4 km/h po ravnom, 300 m/h uspona, 500 m/h spusta;
  ukupno = veće od horizontalnog i vertikalnog vremena + polovina manjeg.

Rezultat je prijedlog za formu ture; admin uvijek može upisati svoje vrijednosti.
"""
import math

from . import dem, difficulty

STEP_M = 25
SMOOTH_WINDOW = 5          # uzoraka (~125 m)
THRESHOLD_M = 5
STEEP_WINDOW_M = 200
PROFILE_POINTS = 200
MAX_SAMPLES = 20000        # ~500 km; ruta je ionako ograničena validacijom
EARTH_R = 6371008.8


def haversine_m(a, b):
    lat1, lng1, lat2, lng2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lng2 - lng1) / 2) ** 2
    return 2 * EARTH_R * math.asin(min(1.0, math.sqrt(h)))


def _samples(route):
    """(udaljenost od starta u m, lat, lng) na svakih ~STEP_M metara, uz sve tačke rute."""
    out = [(0.0, route[0][0], route[0][1])]
    dist = 0.0
    for a, b in zip(route, route[1:]):
        seg = haversine_m(a, b)
        n = max(1, math.ceil(seg / STEP_M))
        for i in range(1, n + 1):
            t = i / n
            out.append((dist + seg * t, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
        dist += seg
        if len(out) > MAX_SAMPLES:
            break
    return out


def _smooth(values):
    half = SMOOTH_WINDOW // 2
    out = []
    for i in range(len(values)):
        win = values[max(0, i - half):i + half + 1]
        out.append(sum(win) / len(win))
    return out


def _gain_loss(elev):
    gain = loss = 0.0
    ref = elev[0]
    for v in elev[1:]:
        if v - ref >= THRESHOLD_M:
            gain += v - ref
            ref = v
        elif ref - v >= THRESHOLD_M:
            loss += ref - v
            ref = v
    return gain, loss


def _steepest(dists, elev):
    """(nagib u %, od m, do m) za najstrmiju dionicu od ~STEEP_WINDOW_M; pozitivan je uspon,
    negativan spust. Ruta kraća od prozora daje nagib cijele rute."""
    best = (0.0, 0.0, dists[-1])
    j = 0
    for i in range(len(dists)):
        while j < len(dists) and dists[j] - dists[i] < STEEP_WINDOW_M:
            j += 1
        if j >= len(dists):
            break
        grade = (elev[j] - elev[i]) / (dists[j] - dists[i]) * 100
        if abs(grade) > abs(best[0]):
            best = (grade, dists[i], dists[j])
    return best


def _profile(dists, elev):
    step = max(1, math.ceil(len(dists) / PROFILE_POINTS))
    idx = list(range(0, len(dists), step))
    if idx[-1] != len(dists) - 1:
        idx.append(len(dists) - 1)
    return [[round(dists[i] / 1000, 2), round(elev[i])] for i in idx]


def walking_time_h(length_km, gain_m, loss_m):
    horizontal = length_km / 4
    vertical = gain_m / 300 + loss_m / 500
    return max(horizontal, vertical) + min(horizontal, vertical) / 2


def round_half(x):
    return max(0.5, math.ceil(x * 2) / 2)


def route_stats(route):
    """Podaci o ruti [[lat, lng], ...] (već provjerenoj s tours.models.validate_route).

    Ako za dio rute nema visina (pločica nije preuzeta, izvan pokrivenosti), `elevation` je None,
    a dužina i trajanje se računaju bez uspona."""
    if not route or len(route) < 2:
        return None
    samples = _samples(route)
    length_m = samples[-1][0]
    length_km = length_m / 1000
    elevation = None
    gain = loss = 0.0
    heights = [dem.elevation(lat, lng) for _, lat, lng in samples]
    if all(h is not None for h in heights):
        dists = [s[0] for s in samples]
        elev = _smooth(heights)
        gain, loss = _gain_loss(elev)
        steep, steep_from, steep_to = _steepest(dists, elev)
        top = max(range(len(heights)), key=heights.__getitem__)
        elevation = {
            'gainM': round(gain),
            'lossM': round(loss),
            'maxM': round(max(heights)),
            'minM': round(min(heights)),
            'startM': round(heights[0]),
            'maxAtKm': round(dists[top] / 1000, 2),
            'steepestPct': round(steep, 1),
            'steepestFromKm': round(steep_from / 1000, 2),
            'steepestToKm': round(steep_to / 1000, 2),
            'profile': _profile(dists, elev),
            'attribution': dem.ATTRIBUTION,
        }
    walking = walking_time_h(length_km, gain, loss)
    level, reasons = difficulty.suggest(walking, elevation)
    return {
        'lengthKm': round(length_km, 1),
        'walkingTimeH': round(walking, 1),
        'elevation': elevation,
        'suggested': {
            'lengthKm': round(length_km, 1),
            'elevationGainM': round(gain) if elevation else None,
            'durationH': round_half(walking),
            'difficulty': level,
            'difficultyReasons': reasons,
        },
    }
