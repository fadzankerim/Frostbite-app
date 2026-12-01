"""Obavještenja za dijeljenje prevoza (kategorija `prevoz`). Samo imena „Ime I.“ i naziv ture;
tekst poruke nikad ne ide u email ni u zvono. Greška obavještenja ne ruši radnju (safe)."""
from django.utils import timezone

from notifications.events import _recently, safe
from notifications.services import link, notify, tour_context
from profiles.people import public_name

from .models import RideJoin


def _ctx(ride, **extra):
    return tour_context(ride.tour, url=link(f'/prevoz/{ride.tour_id}'), **extra)


@safe
def join_requested(ride, user):
    notify([ride.owner], 'prevoz', 'prevoz_zahtjev', _ctx(ride, name=public_name(user)))


@safe
def join_decided(ride, j):
    accepted = j.status == RideJoin.Status.ACCEPTED
    decision = 'prihvaćeno' if accepted else 'odbijeno'
    notify([j.user], 'prevoz', 'prevoz_odluka',
           _ctx(ride, name=public_name(ride.owner), decision=decision.capitalize(), decision_lower=decision))


@safe
def message_posted(ride, author):
    """Ostalima u dogovoru; najviše jedno obavještenje na sat po primaocu i oglasu."""
    hour = timezone.now().strftime('%Y%m%d%H')
    people = [ride.owner] + [j.user for j in ride.joins.filter(status=RideJoin.Status.ACCEPTED).select_related('user')]
    for u in people:
        if u.pk == author.pk or _recently(u, 'prevoz_poruka'):
            continue
        notify([u], 'prevoz', 'prevoz_poruka', _ctx(ride), key=f'prevoz-{ride.pk}-{u.pk}-{hour}')
