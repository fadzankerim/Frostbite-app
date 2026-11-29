"""Iskustvo (XP) i nivoi. Sve se računa na serveru iz podataka koje je potvrdio neko drugi:

- prisustvo na turi evidentira vodič (prijava sama ne donosi ništa, pa se XP ne može „nabiti“);
- bedževe dodjeljuje server;
- vođenje se broji tek kad je tura ODRŽANA (izvještaj vodiča).

Društvo dobija iskustvo za održane ture i prisutne učesnike na njima.
"""
from django.db.models import Count, Q, Sum

from badges.models import UserBadge
from tours.models import Tour, TourGuide, TourRegistration

DIFFICULTY_XP = {Tour.Difficulty.EASY: 50, Tour.Difficulty.MEDIUM: 80, Tour.Difficulty.HARD: 120,
                 Tour.Difficulty.VERY_HARD: 160}
KM_XP = 2                   # po kilometru
ELEVATION_PER_XP = 25       # 1 XP na 25 m uspona
BADGE_XP = 30               # po nivou bedža (bronza 30, srebro 60, zlato 90)
GUIDE_XP = 80               # po održanoj turi koju je vodio
CLUB_TOUR_XP = 100          # društvo: po održanoj turi
CLUB_PERSON_XP = 15         # društvo: po prisutnom učesniku

# (prag XP, naziv); nivo = redni broj (1-10)
LEVELS = [
    (0, 'Početnik iz doline'),
    (150, 'Šumski izletnik'),
    (400, 'Planinar'),
    (800, 'Grebenaš'),
    (1300, 'Lovac na vrhove'),
    (2000, 'Gorski vuk'),
    (3000, 'Snježni leopard'),
    (4300, 'Frostijev šegrt'),
    (6000, 'Jeti'),
    (8000, 'Legenda planina'),
]
CLUB_LEVELS = [
    (0, 'Novo društvo'),
    (300, 'Družina sa staze'),
    (800, 'Planinska četa'),
    (1600, 'Gorski odred'),
    (2800, 'Čuvari staza'),
    (4500, 'Društvo vrhova'),
    (7000, 'Gorska legija'),
    (10000, 'Snježna bratovština'),
    (14000, 'Krovovi Bosne'),
    (20000, 'Legendarno društvo'),
]
MAX_LEVEL = len(LEVELS)


def attended(user):
    """Prisustva koja broje: vodič je potvrdio prisustvo, tura nije otkazana."""
    return (TourRegistration.objects
            .filter(user=user, status=TourRegistration.Status.REGISTERED,
                    attendance=TourRegistration.Attendance.PRESENT)
            .exclude(tour__status=Tour.Status.CANCELLED))


def tour_xp(tour):
    return DIFFICULTY_XP.get(tour.difficulty, 50) + round(float(tour.length_km) * KM_XP) \
        + tour.elevation_gain_m // ELEVATION_PER_XP


def user_xp(user):
    if user.is_system_admin:
        return 0
    xp = sum(tour_xp(r.tour) for r in attended(user).select_related('tour'))
    xp += BADGE_XP * (UserBadge.objects.filter(user=user).aggregate(t=Sum('badge__tier'))['t'] or 0)
    xp += GUIDE_XP * TourGuide.objects.filter(user=user, status=TourGuide.Status.APPROVED,
                                              tour__status=Tour.Status.DONE).count()
    return xp


def club_xp(club):
    agg = Tour.objects.filter(club=club, status=Tour.Status.DONE).aggregate(
        tours=Count('id', distinct=True),
        people=Count('registrations', filter=Q(registrations__attendance=TourRegistration.Attendance.PRESENT,
                                               registrations__status=TourRegistration.Status.REGISTERED)))
    return CLUB_TOUR_XP * agg['tours'] + CLUB_PERSON_XP * agg['people']


def level_for(xp, table=LEVELS):
    """-> {'level', 'name', 'xp', 'floor', 'next' (None na zadnjem nivou)}"""
    idx = max(i for i, (floor, _) in enumerate(table) if xp >= floor)
    nxt = table[idx + 1][0] if idx + 1 < len(table) else None
    return {'level': idx + 1, 'name': table[idx][1], 'xp': xp, 'floor': table[idx][0], 'next': nxt}


def user_level(user):
    return level_for(user_xp(user))


def club_level(club):
    return level_for(club_xp(club), CLUB_LEVELS)
