"""Prijedlog težine ture po pravilima (P24), iz podataka izračunatih iz rute.

Namjerno jednostavno i objašnjivo, bez mašinskog učenja: admin vidi zašto je predložena težina
takva i uvijek odlučuje sam. Pragovi su polazna tačka; kalibrišu se kad se skupi dovoljno ocjena
„koliko je tura bila teška“ iz evaluacija (tours/feedback.py).

Bodovi napora = veći od bodova za vrijeme hoda (DIN 33466, bez pauza) i bodova za uspon, uz +1 za
vrlo strme dijelove (≥ STEEP_PCT na ~200 m). Najviša tačka ne mijenja bodove (Dinaridi su do
~2400 m), ali se navodi kao razlog kad je visoka.

    0 -> Laka · 1-2 -> Srednja · 3 -> Teška · 4+ -> Vrlo teška
"""
from bisect import bisect_right

TIME_STEPS_H = (3, 5, 7, 9)            # < 3 h: 0 bodova ... ≥ 9 h: 4
GAIN_STEPS_M = (400, 800, 1200, 1600)  # < 400 m: 0 ... ≥ 1600 m: 4
STEEP_PCT = 50
HIGH_M = 1800
LEVELS = ((0, 'LAKA'), (1, 'SREDNJA'), (3, 'TESKA'), (4, 'VRLO_TESKA'))


def _fmt(n):
    return f'{n:,.1f}'.replace(',', ' ').replace('.', ',').removesuffix(',0')


def suggest(walking_h, elevation):
    """(šifra težine, razlozi) za vrijeme hoda u satima i dict `elevation` iz route_stats (ili None)."""
    time_pts = bisect_right(TIME_STEPS_H, walking_h)
    reasons = [f'~{_fmt(walking_h)} h hoda bez pauza']
    gain_pts = 0
    steep = 0
    if elevation:
        gain_pts = bisect_right(GAIN_STEPS_M, elevation['gainM'])
        reasons.insert(0 if gain_pts >= time_pts else 1, f'{_fmt(elevation["gainM"])} m uspona')
        if abs(elevation['steepestPct']) >= STEEP_PCT:
            steep = 1
            reasons.append(f'vrlo strmi dijelovi (do {_fmt(abs(elevation["steepestPct"]))} %)')
        if elevation['maxM'] >= HIGH_M:
            reasons.append(f'najviša tačka {_fmt(elevation["maxM"])} m')
    score = max(time_pts, gain_pts) + steep
    code = next(c for threshold, c in reversed(LEVELS) if score >= threshold)
    return code, reasons
