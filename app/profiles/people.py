"""Suučesnici i profili planinara (odluke vlasnika 29.11.2026. i 01.12.2026.):

- spisak prijavljenih na turi vide samo SUUČESNICI: planinari s aktivnom prijavom (prijavljen ili
  lista čekanja) na istoj neotkazanoj turi, i odobreni vodič te ture;
- PROFIL vidi svaki prijavljeni korisnik, gdje god naiđe na osobu (person() daje id za link);
- profil je podrazumijevano vidljiv, a planinar ga u postavkama može sakriti (tada je na spisku
  anoniman "Planinar", bez linka, a njegov profil daje 404);
- profil VODIČA je uvijek javan (nudi uslugu): aktivan vodič odobrenog društva ne može ga sakriti;
- ime se prikazuje kao "Ime I." (inicijal prezimena);
- historija: održane ture s potvrđenim prisustvom (naziv, regija, mjesec i godina, polazna tačka),
  bez tačnih datuma; nikad kontakt, zdravstveni podaci, članstva ni prijave na buduće ture.

Tuđi ili nedostupan profil daje 404, isto kao nepostojeći (bez otkrivanja da nalog postoji).
"""
from django.db.models import Q, Sum
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone

from accounts.models import User
from badges.models import UserBadge
from clubs.models import Club, ClubGuide, ClubMembership
from organizers.models import GuideProfile
from tours.models import Tour, TourGuide, TourRegistration

from . import about, avatars, guide, levels

ACTIVE = [TourRegistration.Status.REGISTERED, TourRegistration.Status.WAITLIST]
HISTORY_LIMIT = 100


def public_name(user):
    last = user.last_name.strip()
    return f'{user.first_name.strip()} {last[0]}.' if last else user.first_name.strip()


def avatar_of(user):
    return avatars.shown(user.avatar, avatars.HIKER_BY_CODE, avatars.DEFAULT_HIKER)


def _viewable_users():
    return User.objects.filter(is_active=True, deleted_at__isnull=True, is_system_admin=False)


def public_guide_ids(user_ids):
    """Od datih korisnika: oni čiji je profil uvijek javan (aktivni vodiči odobrenih društava i
    odobreni samostalni vodiči)."""
    ids = list(user_ids)
    club = ClubGuide.objects.filter(user_id__in=ids, is_active=True, club__status=Club.Status.APPROVED).values_list('user_id', flat=True)
    solo = GuideProfile.objects.filter(user_id__in=ids, status=GuideProfile.Status.APPROVED).values_list('user_id', flat=True)
    return set(club) | set(solo)


def is_public_guide(user):
    return bool(public_guide_ids([user.pk]))


def _viewable(viewer, user, guides):
    if not user.is_active or user.deleted_at is not None or user.is_system_admin:
        return False
    return user.pk == getattr(viewer, 'pk', None) or user.profile_public or user.pk in guides


def persons(users, viewer):
    """{user_id: {id|None, name, avatar}} za listu korisnika jednim upitom za vodiče.
    id je None kad gledalac ne smije otvoriti profil (frontend tada ne pravi link)."""
    users = [u for u in users if u is not None]
    guides = public_guide_ids({u.pk for u in users})
    return {u.pk: {'id': u.pk if _viewable(viewer, u, guides) else None, 'name': public_name(u), 'avatar': avatar_of(u)}
            for u in users}


def person(user, viewer):
    """Osoba za prikaz s linkom na profil (vidi persons)."""
    return persons([user], viewer)[user.pk] if user is not None else None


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
    """Korisnik čiji profil gledalac (prijavljen) smije vidjeti, inače 404."""
    target = get_object_or_404(_viewable_users(), pk=pk)
    if not _viewable(viewer, target, public_guide_ids([target.pk])):
        raise Http404
    return target


def _clubs(user):
    """Društva na profilu: gdje vodi ili upravlja (javna uloga, uvijek), članstva samo uz show_clubs."""
    rows = {}
    for c in Club.objects.filter(guides__user=user, guides__is_active=True, status=Club.Status.APPROVED).distinct():
        rows[c.pk] = {'id': c.pk, 'name': c.name, 'avatar': c.avatar, 'roles': ['Vodič']}
    for c in Club.objects.filter(admins__user=user, status=Club.Status.APPROVED).distinct():
        rows.setdefault(c.pk, {'id': c.pk, 'name': c.name, 'avatar': c.avatar, 'roles': []})['roles'].append('Admin')
    if user.show_clubs:
        today = timezone.localdate()
        valid = ClubMembership.objects.filter(Q(valid_until__isnull=True) | Q(valid_until__gte=today), user=user,
                                              status=ClubMembership.Status.APPROVED, club__status=Club.Status.APPROVED)
        for m in valid.select_related('club'):
            c = m.club
            rows.setdefault(c.pk, {'id': c.pk, 'name': c.name, 'avatar': c.avatar, 'roles': []})['roles'].append('Član')
    return sorted(rows.values(), key=lambda r: r['name'])


def _yearly(attended):
    """Tekuća godina po mjesecima: broj tura, km i uspon (samo održane ture s potvrđenim prisustvom)."""
    year = timezone.localdate().year
    months = [{'month': m, 'tours': 0, 'km': 0.0, 'elevation': 0} for m in range(1, 13)]
    for r in attended:
        local = timezone.localtime(r.tour.start_at)
        if local.year == year:
            row = months[local.month - 1]
            row['tours'] += 1
            row['km'] = round(row['km'] + float(r.tour.length_km), 1)
            row['elevation'] += r.tour.elevation_gain_m
    return {'year': year, 'months': months}


def _peaks(attended, limit=3):
    """Najviše tačke s održanih tura (iz visinskih podataka rute), bez tačnih datuma."""
    rows = []
    for r in attended:
        elevation = (r.tour.terrain or {}).get('elevation') or {}
        top = elevation.get('maxM') if isinstance(elevation, dict) else None
        if isinstance(top, (int, float)):
            rows.append({'tourId': r.tour_id, 'name': r.tour.name, 'region': r.tour.region, 'maxM': round(top),
                         'month': timezone.localtime(r.tour.start_at).strftime('%Y-%m')})
    best = {}
    for row in sorted(rows, key=lambda x: -x['maxM']):
        best.setdefault(row['name'], row)
    return list(best.values())[:limit]


def _recent(history, user, limit=6):
    """Nedavna aktivnost: održane ture i osvojeni bedževi, po mjesecu (bez tačnih datuma)."""
    items = [{'kind': 'tour', 'id': h['id'], 'label': h['name'], 'month': h['month']} for h in history[:limit]]
    for ub in UserBadge.objects.filter(user=user).select_related('badge').order_by('-awarded_at')[:limit]:
        items.append({'kind': 'badge', 'id': ub.badge.code, 'label': ub.badge.name,
                      'month': timezone.localtime(ub.awarded_at).strftime('%Y-%m')})
    return sorted(items, key=lambda x: x['month'], reverse=True)[:limit]


def _together(viewer, target):
    """Održane ture na kojima su gledalac i vlasnik profila oboje bili (potvrđeno prisustvo)."""
    if not getattr(viewer, 'is_authenticated', False):
        return []
    mine = levels.attended(viewer).filter(tour__status=Tour.Status.DONE).values('tour')
    regs = (levels.attended(target).filter(tour__status=Tour.Status.DONE, tour__in=mine)
            .select_related('tour').order_by('-tour__start_at')[:20])
    return [{'id': r.tour_id, 'name': r.tour.name, 'month': timezone.localtime(r.tour.start_at).strftime('%Y-%m')}
            for r in regs]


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
    me = target.pk == viewer.pk
    return {
        'about': {k: v for k, v in about.payload(target).items() if me or k != 'showClubs'},
        'clubs': _clubs(target),
        'yearly': _yearly(attended),
        'peaks': _peaks(attended),
        'recent': _recent(history, target),
        'together': [] if me else _together(viewer, target),
        'guide': guide.section(target, viewer),
        'id': target.pk, 'name': public_name(target), 'avatar': avatar_of(target), 'me': me,
        'hidden': not target.profile_public and not is_public_guide(target), 'memberSince': target.date_joined.year, 'level': lvl,
        'stats': {'tours': attended.count(), 'km': round(float(agg['km'] or 0), 1), 'elevation': agg['up'] or 0,
                  'regions': len(regions)},
        'regions': [{'name': k, 'count': v} for k, v in sorted(regions.items(), key=lambda kv: (-kv[1], kv[0]))],
        'badges': badges,
        'history': history,
    }
