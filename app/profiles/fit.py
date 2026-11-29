"""„Prikladno za mene“ (P26): da li je tura u zoni dosadašnjeg iskustva planinara ili izazov.

Iskustvo = ture na kojima je vodič potvrdio prisustvo (isto kao XP, profiles/levels.py), pa se ne
može „nabiti“ prijavama. Bez nijedne takve ture oznake nema: aplikacija ne nagađa.

Tura je u zoni kad nije teža od najteže dosad i ne prelazi najveći uspon, dužinu i trajanje dosad
uz malu toleranciju (ljudi rastu postepeno; 50 m ili 1 km više nije novi izazov). Inače je izazov,
uz razloge (šta tačno prelazi i koliko), da planinar sam odluči. Ovo je savjet, ne zabrana:
prijavu na turu ova oznaka ne mijenja.

Oznaku vidi samo prijavljeni korisnik i samo za sebe; javni API tura je ista za sve.
"""
from django.db.models import Max

from tours.models import Tour

from .levels import attended

RANK = {Tour.Difficulty.EASY: 0, Tour.Difficulty.MEDIUM: 1, Tour.Difficulty.HARD: 2, Tour.Difficulty.VERY_HARD: 3}
LABEL = dict(Tour.Difficulty.choices)
# tolerancija: najveće dosad × faktor + dodatak
GAIN_TOL = (1.2, 100)       # m
LENGTH_TOL = (1.25, 2)      # km
DURATION_TOL = (1.25, 1)    # h

ZONE = 'ZONA'
CHALLENGE = 'IZAZOV'


def _n(v):
    return f'{v:,.1f}'.replace(',', ' ').replace('.', ',').removesuffix(',0')


def _tours(n):
    if n % 10 == 1 and n % 100 != 11:
        return 'tura'
    if 2 <= n % 10 <= 4 and not 12 <= n % 100 <= 14:
        return 'ture'
    return 'tura'


def experience(user):
    """Najveće dosad iz potvrđenih prisustava, ili None ako ih nema."""
    qs = attended(user)
    agg = qs.aggregate(gain=Max('tour__elevation_gain_m'), length=Max('tour__length_km'),
                       duration=Max('tour__duration_h'))
    count = qs.count()
    if not count:
        return None
    ranks = [RANK.get(d, 0) for d in qs.values_list('tour__difficulty', flat=True).distinct()]
    top = max(ranks)
    return {
        'tours': count,
        'rank': top,
        'difficulty': next(code for code, r in RANK.items() if r == top),
        'gainM': agg['gain'] or 0,
        'lengthKm': float(agg['length'] or 0),
        'durationH': float(agg['duration'] or 0),
    }


def _over(value, best, tol):
    factor, extra = tol
    return value > best * factor + extra


def assess(tour, exp):
    """{'fit': ZONA | IZAZOV, 'reasons': [...]} za turu i iskustvo (None ako nema iskustva)."""
    if exp is None:
        return None
    reasons = []
    if RANK.get(tour.difficulty, 0) > exp['rank']:
        reasons.append(f'teža od svih dosadašnjih (najteža: {LABEL[exp["difficulty"]]})')
    gain, length, duration = tour.elevation_gain_m, float(tour.length_km), float(tour.duration_h)
    if _over(gain, exp['gainM'], GAIN_TOL):
        reasons.append(f'veći uspon nego dosad ({_n(gain)} m; vaš najveći {_n(exp["gainM"])} m)')
    if _over(length, exp['lengthKm'], LENGTH_TOL):
        reasons.append(f'duža nego dosad ({_n(length)} km; vaša najduža {_n(exp["lengthKm"])} km)')
    if _over(duration, exp['durationH'], DURATION_TOL):
        reasons.append(f'traje duže nego dosad ({_n(duration)} h; najduže {_n(exp["durationH"])} h)')
    if reasons:
        return {'fit': CHALLENGE, 'reasons': reasons}
    return {'fit': ZONE, 'reasons': [f'u granicama vašeg iskustva: {exp["tours"]} {_tours(exp["tours"])} s potvrđenim '
                                     f'prisustvom, najveći uspon {_n(exp["gainM"])} m']}
