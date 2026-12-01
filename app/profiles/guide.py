"""Sekcija vodiča na javnom profilu i javne recenzije (P36).

- Prikazuje se za vodiče odobrenih društava i odobrene samostalne vodiče (profil im je uvijek javan).
- Broj licence se ne prikazuje; „Licenca provjerena“ znači da ju je provjerio sistemski admin
  (samostalni vodič) ili da je društvo upisalo broj licence za svog vodiča.
- Prosječna ocjena: ocjene tura na kojima je korisnik bio ODOBREN vodič; prikazuje se tek od
  RATING_MIN ocjena, da jedna ocjena ne bi otkrila ko je ocjenjivao.
- Recenzije: samo komentari uz izričit pristanak autora (`public`), koje sistemski admin nije sakrio.
  Autor je „Ime I.“ s linkom, ili anonimni „Planinar“ ako mu je profil skriven.
"""
from django.db.models import Avg, Count
from django.utils import timezone

from clubs.models import Club, ClubGuide
from organizers.models import GuideProfile
from tours.models import Tour, TourFeedback, TourGuide, TourRegistration

RATING_MIN = 3
REVIEWS_LIMIT = 20
UPCOMING_LIMIT = 6


def guided_tours(user):
    """Ture na kojima je korisnik bio ili jeste odobreni vodič (uključuje vlastite ture organizatora)."""
    return Tour.objects.filter(guide_assignments__user=user, guide_assignments__status=TourGuide.Status.APPROVED)


def public_reviews(user):
    return (TourFeedback.objects
            .filter(registration__tour__in=guided_tours(user), registration__status=TourRegistration.Status.REGISTERED,
                    public=True, hidden_at__isnull=True)
            .exclude(comment='')
            .select_related('registration__user', 'registration__tour')
            .order_by('-created_at'))


def section(target, viewer):
    """Podaci vodiča za profil, ili None ako korisnik nije vodič."""
    from profiles.people import persons
    from tours.api import tour_summary
    from tours.queries import public_tours

    solo = GuideProfile.objects.filter(user=target, status=GuideProfile.Status.APPROVED).first()
    club_rows = list(ClubGuide.objects.filter(user=target, is_active=True, club__status=Club.Status.APPROVED)
                     .select_related('club').order_by('club__name'))
    if solo is None and not club_rows:
        return None

    tours = guided_tours(target)
    ratings = (TourFeedback.objects.filter(registration__tour__in=tours,
                                           registration__status=TourRegistration.Status.REGISTERED)
               .aggregate(avg=Avg('rating'), n=Count('id')))
    n = ratings['n'] or 0
    upcoming = (public_tours().filter(pk__in=tours.values('pk')).order_by('start_at')[:UPCOMING_LIMIT])
    reviews = list(public_reviews(target)[:REVIEWS_LIMIT])
    who = persons([r.registration.user for r in reviews], viewer)
    return {
        'solo': solo is not None,
        'verified': solo is not None or any(g.license_number for g in club_rows),
        'licenseIssuer': solo.license_issuer if solo else '',
        'experienceYears': solo.experience_years if solo else None,
        'regions': solo.regions if solo else '',
        'about': solo.about_guiding if solo else '',
        'clubs': [{'id': g.club_id, 'name': g.club.name} for g in club_rows],
        'led': tours.filter(status=Tour.Status.DONE).distinct().count(),
        'rating': {'average': round(ratings['avg'], 1) if n >= RATING_MIN else None, 'count': n, 'min': RATING_MIN},
        'upcoming': [tour_summary(t) for t in upcoming],
        'reviews': [{
            'id': r.pk, 'rating': r.rating, 'comment': r.comment,
            'month': timezone.localtime(r.created_at).strftime('%Y-%m'),
            'tour': {'id': r.registration.tour_id, 'name': r.registration.tour.name},
            'author': who[r.registration.user_id] if who[r.registration.user_id]['id'] is not None
            else {'id': None, 'name': 'Planinar', 'avatar': None},
            'reported': r.reported_at is not None,
        } for r in reviews],
        'canReport': getattr(viewer, 'pk', None) == target.pk,
    }
