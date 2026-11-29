"""Suučesnici i profili planinara (odluka vlasnika, 29.11.2026.):

- spisak prijavljenih na turi i profile drugih vide samo SUUČESNICI: planinari s aktivnom
  prijavom (prijavljen ili lista čekanja) na istoj neotkazanoj turi, i odobreni vodič te ture;
- profil je podrazumijevano vidljiv, a planinar ga u postavkama može sakriti (tada je na spisku
  anoniman "Planinar", bez linka, a njegov profil daje 404);
- ime se prikazuje kao "Ime I." (inicijal prezimena);
- historija: održane ture s potvrđenim prisustvom (naziv, regija, mjesec i godina, polazna tačka),
  bez tačnih datuma; nikad kontakt, zdravstveni podaci, članstva ni prijave na buduće ture.

Tuđi ili nedostupan profil daje 404, isto kao nepostojeći (bez otkrivanja da nalog postoji).
"""
from django.db.models import Exists, OuterRef, Sum
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone

from accounts.models import User
from badges.models import UserBadge
from tours.models import Tour, TourGuide, TourRegistration

from . import avatars, levels

ACTIVE = [TourRegistration.Status.REGISTERED, TourRegistration.Status.WAITLIST]
HISTORY_LIMIT = 100


def public_name(user):
    last = user.last_name.strip()
    return f'{user.first_name.strip()} {last[0]}.' if last else user.first_name.strip()


def avatar_of(user):
    return avatars.shown(user.avatar, avatars.HIKER_BY_CODE, avatars.DEFAULT_HIKER)


def _shared_tours(user):
    """Ture (neotkazane) na kojima korisnik ima aktivnu prijavu ili je odobreni vodič."""
    regs = TourRegistration.objects.filter(user=user, status__in=ACTIVE).values('tour')
    led = TourGuide.objects.filter(user=user, status=TourGuide.Status.APPROVED).values('tour')
    return Tour.objects.exclude(status=Tour.Status.CANCELLED).filter(pk__in=regs.union(led))


def can_see_participants(user, tour):
    if not user.is_authenticated or tour.status == Tour.Status.CANCELLED:
        return False
    return (TourRegistration.objects.filter(tour=tour, user=user, status__in=ACTIVE).exists()
            or TourGuide.objects.filter(tour=tour, user=user, status=TourGuide.Status.APPROVED).exists())


def participants(viewer, tour):
    """Prijavljeni učesnici ture za suučesnika. Skriveni profili su anonimni (osim samog sebe)."""
    regs = (TourRegistration.objects.filter(tour=tour, status=TourRegistration.Status.REGISTERED)
            .select_related('user').order_by('created_at'))
    out = []
    for r in regs:
        u = r.user
        me = u.pk == viewer.pk
        if (u.profile_public and u.is_active and u.deleted_at is None) or me:
            out.append({'id': u.pk, 'name': public_name(u), 'avatar': avatar_of(u), 'me': me,
                        'hidden': not u.profile_public})
        else:
            out.append({'id': None, 'name': 'Planinar', 'avatar': None, 'me': False, 'hidden': True})
    out.sort(key=lambda p: not p['me'])            # "Vi" prvi
    waitlist = TourRegistration.objects.filter(tour=tour, status=TourRegistration.Status.WAITLIST).count()
    return {'count': len(out), 'waitlist': waitlist, 'participants': out}


def visible_profile(viewer, pk):
    """Korisnik čiji profil gledalac smije vidjeti, inače 404."""
    target = get_object_or_404(User.objects.filter(is_active=True, deleted_at__isnull=True, is_system_admin=False), pk=pk)
    if target.pk == viewer.pk:
        return target
    if not target.profile_public:
        raise Http404
    shared = _shared_tours(viewer).filter(
        Exists(TourRegistration.objects.filter(tour=OuterRef('pk'), user=target, status__in=ACTIVE)))
    if not shared.exists():
        raise Http404
    return target


def profile(viewer, target):
    lvl = levels.user_level(target)
    attended = (levels.attended(target).filter(tour__status=Tour.Status.DONE)
                .select_related('tour').order_by('-tour__start_at'))
    agg = attended.aggregate(km=Sum('tour__length_km'), up=Sum('tour__elevation_gain_m'))
    history, regions = [], {}
    for r in attended[:HISTORY_LIMIT]:
        t = r.tour
        start = t.route[0] if isinstance(t.route, list) and len(t.route) >= 2 else None
        history.append({
            'id': t.pk, 'name': t.name, 'region': t.region,
            'month': timezone.localtime(t.start_at).strftime('%Y-%m'),      # bez tačnog datuma
            'difficulty': {'code': t.difficulty, 'label': t.get_difficulty_display()},
            'start': [float(start[0]), float(start[1])] if start else None,
        })
    for t in Tour.objects.filter(pk__in=attended.values('tour')).values_list('region', flat=True):
        if t:
            regions[t] = regions.get(t, 0) + 1
    badges = [{'code': ub.badge.code, 'name': ub.badge.name, 'description': ub.badge.description,
               'icon': ub.badge.icon, 'tier': ub.badge.tier, 'role': ub.badge.role}
              for ub in UserBadge.objects.filter(user=target).select_related('badge').order_by('-badge__tier', 'awarded_at')]
    return {
        'id': target.pk, 'name': public_name(target), 'avatar': avatar_of(target), 'me': target.pk == viewer.pk,
        'hidden': not target.profile_public, 'memberSince': target.date_joined.year, 'level': lvl,
        'stats': {'tours': attended.count(), 'km': round(float(agg['km'] or 0), 1), 'elevation': agg['up'] or 0,
                  'regions': len(regions)},
        'regions': [{'name': k, 'count': v} for k, v in sorted(regions.items(), key=lambda kv: (-kv[1], kv[0]))],
        'badges': badges,
        'history': history,
    }
