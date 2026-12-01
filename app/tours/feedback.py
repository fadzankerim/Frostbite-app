"""Evaluacija ture nakon povratka: ocjena 1-5 i kratak komentar.

- Ocjenu daje samo prisutni učesnik (prijava PRIJAVLJEN, prisustvo PRISUSTVOVAO) neotkazane ture.
- Rok: od povratka (polazak + trajanje, ili ranije ako vodič preda izvještaj) do FEEDBACK_DAYS dana
  nakon polaska. Do isteka roka ocjena se može izmijeniti.
- Admin društva je vidi uvijek bez imena: prosjek, raspodjela i komentari.
- Samo uz izričit pristanak učesnika (`public`, P36) komentar postaje javna recenzija na profilu
  vodiča ture (profiles/guide.py), s imenom u obliku „Ime I.“ (ili „Planinar“ ako je profil skriven).
"""
import re
from datetime import timedelta

from django.db import transaction
from django.db.models import Avg, Count
from django.http import Http404
from django.utils import timezone

from audit.log import audit

from .models import Tour, TourFeedback, TourRegistration

FEEDBACK_DAYS = 30
COMMENT_MAX = 1000
_CONTROL = re.compile(r'[\x00-\x08\x0b-\x1f\x7f]')       # bez kontrolnih znakova; novi red ostaje


class FeedbackError(Exception):
    pass


def window(tour):
    """(od, do) za ocjenu ture."""
    opens = tour.start_at + timedelta(hours=float(tour.duration_h))
    if tour.status == Tour.Status.DONE:
        opens = min(opens, max(tour.start_at, tour.updated_at))
    return opens, tour.start_at + timedelta(days=FEEDBACK_DAYS)


def can_rate(reg, now=None):
    now = now or timezone.now()
    tour = reg.tour
    if (reg.status != TourRegistration.Status.REGISTERED or reg.attendance != TourRegistration.Attendance.PRESENT
            or tour.status == Tour.Status.CANCELLED):
        return False
    opens, closes = window(tour)
    return opens <= now <= closes


def state(reg, now=None):
    """Podaci o ocjeni za listu vlastitih prijava (None ako ocjena nije moguća ni data)."""
    fb = getattr(reg, 'feedback', None)
    allowed = can_rate(reg, now)
    if not allowed and fb is None:
        return None
    return {
        'canRate': allowed,
        'until': window(reg.tour)[1].isoformat(),
        'rating': fb.rating if fb else None,
        'comment': fb.comment if fb else '',
        'perceivedDifficulty': (fb.perceived_difficulty or None) if fb else None,
        'public': fb.public if fb else False,
    }


def clean_comment(value):
    if value is None:
        return ''
    if not isinstance(value, str):
        raise FeedbackError('Komentar nije ispravan.')
    text = _CONTROL.sub('', value).strip()
    if len(text) > COMMENT_MAX:
        raise FeedbackError(f'Komentar može imati najviše {COMMENT_MAX} znakova.')
    return text


def clean_perceived(value):
    """Težina po osjećaju: jedna od šifri TourFeedback.Perceived ili prazno (pitanje nije obavezno)."""
    if value in (None, ''):
        return ''
    if value not in TourFeedback.Perceived.values:
        raise FeedbackError('Odgovor o težini nije ispravan.')
    return value


def save(request, reg_pk, rating, comment, perceived=None, public=False):
    """Upisuje ili mijenja ocjenu vlastite prijave. Tuđa ili nepostojeća prijava daje 404."""
    if not isinstance(rating, int) or isinstance(rating, bool) or not 1 <= rating <= 5:
        raise FeedbackError('Ocjena mora biti cijeli broj od 1 do 5.')
    comment = clean_comment(comment)
    perceived = clean_perceived(perceived)
    with transaction.atomic():
        reg = (TourRegistration.objects.select_for_update().select_related('tour')
               .filter(user=request.user, pk=reg_pk).first())
        if reg is None:
            raise Http404
        if not can_rate(reg):
            raise FeedbackError('Ovu turu ne možete ocijeniti: ocjenu daju samo prisutni učesnici, '
                                f'nakon povratka i najkasnije {FEEDBACK_DAYS} dana nakon polaska.')
        fb, created = TourFeedback.objects.update_or_create(
            registration=reg, defaults={'rating': rating, 'comment': comment, 'perceived_difficulty': perceived,
                                        'public': public is True})
    audit(request, 'TURA_OCJENA' if created else 'TURA_OCJENA_IZMJENA', 'tour', reg.tour_id)
    return fb


def _for_tours(tours):
    return TourFeedback.objects.filter(registration__tour__in=tours,
                                       registration__status=TourRegistration.Status.REGISTERED)


def perceived_counts(qs):
    """Koliko je učesnika turu doživjelo lakšom, kao navedeno ili težom (samo oni koji su odgovorili)."""
    counts = dict(qs.exclude(perceived_difficulty='').values_list('perceived_difficulty')
                  .annotate(c=Count('id')).values_list('perceived_difficulty', 'c'))
    return [{'code': code, 'label': label, 'count': counts.get(code, 0)} for code, label in TourFeedback.Perceived.choices]


def tour_summary(tour):
    """Zbirno za admina društva: bez imena i bez veze s prijavom."""
    qs = _for_tours([tour])
    agg = qs.aggregate(avg=Avg('rating'), n=Count('id'))
    dist = dict(qs.values_list('rating').annotate(c=Count('id')).values_list('rating', 'c'))
    comments = [{'rating': r, 'text': t, 'date': timezone.localdate(d).isoformat()}
                for r, t, d in qs.exclude(comment='').order_by('-created_at').values_list('rating', 'comment', 'created_at')]
    return {
        'count': agg['n'],
        'average': round(agg['avg'], 1) if agg['avg'] is not None else None,
        'distribution': [{'rating': i, 'count': dist.get(i, 0)} for i in range(1, 6)],
        'difficulty': perceived_counts(qs),
        'comments': comments,
    }


def club_summary(club, days=90):
    """Prosjek ocjena tura društva u posljednjih `days` dana (za pregled društva)."""
    since = timezone.now() - timedelta(days=days)
    tours = Tour.objects.filter(club=club, start_at__gte=since)
    agg = _for_tours(tours).aggregate(avg=Avg('rating'), n=Count('id'), t=Count('registration__tour', distinct=True))
    return {'days': days, 'count': agg['n'], 'tours': agg['t'],
            'average': round(agg['avg'], 1) if agg['avg'] is not None else None,
            'difficulty': perceived_counts(_for_tours(tours))}
