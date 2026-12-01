"""Dijeljenje prevoza (P29): pravila. API (rides/api.py) samo zove ove funkcije.

- Oglase vide i objavljuju samo SUUČESNICI ture (aktivna prijava ili lista čekanja) i odobreni
  vodič, isto kao spisak „Ko ide“ (profiles/people.py). Ostali dobijaju 404.
- Svako ima najviše jedan oglas po turi: „nudim prevoz“ (slobodna mjesta) ili „trebam prevoz“.
- Javljanje: na „nudim“ se traži mjesto, na „trebam“ se nudi prevoz; autor oglasa prihvata ili
  odbija. Na „nudim“ prihvaćenih nikad nema više od broja mjesta.
- Dogovor ide porukama unutar aplikacije (vide ih samo autor i prihvaćeni), bez telefona.
- Ime je „Ime I.“: objava oglasa ili javljanje je svjesna radnja, pa se ime prikazuje i kad je
  profil skriven (profil sam i dalje nije dostupan).
- Sve se briše dan nakon ture, pri otkazivanju ture i kad vlasnik više nije na turi (purge).
"""
import re
from datetime import datetime, timedelta

from django.db import IntegrityError, transaction
from django.db.models import Count, Prefetch, Q
from django.http import Http404
from django.utils import timezone

from profiles.people import can_see_participants, persons, public_name
from tours.models import Tour, TourGuide, TourRegistration

from .models import Ride, RideJoin, RideMessage

ACTIVE = [TourRegistration.Status.REGISTERED, TourRegistration.Status.WAITLIST]
KEEP_AFTER = timedelta(days=1)
MAX_MESSAGES = 200
EARLIEST_DEPART = timedelta(hours=24)
_CONTROL = re.compile(r'[\x00-\x08\x0b-\x1f\x7f​-‏‪-‮⁦-⁩]')
DT_FORMAT = '%Y-%m-%dT%H:%M'


class RideError(Exception):
    pass


def tour_end(tour):
    return tour.start_at + timedelta(hours=float(tour.duration_h))


def _text(value, limit, label, required=False, multiline=False):
    if value is None:
        value = ''
    if not isinstance(value, str):
        raise RideError(f'{label}: neispravna vrijednost.')
    text = _CONTROL.sub('', value)
    text = text.strip() if multiline else re.sub(r'\s+', ' ', text).strip()
    if required and not text:
        raise RideError(f'{label}: obavezno polje.')
    if len(text) > limit:
        raise RideError(f'{label}: najviše {limit} znakova.')
    return text


def _depart(value, tour):
    if value in (None, ''):
        return None
    if not isinstance(value, str):
        raise RideError('Vrijeme polaska nije ispravno.')
    try:
        dt = timezone.make_aware(datetime.strptime(value, DT_FORMAT))
    except ValueError as e:
        raise RideError('Vrijeme polaska nije ispravno.') from e
    if not tour.start_at - EARLIEST_DEPART <= dt <= tour.start_at:
        raise RideError('Polazak mora biti u 24 sata prije polaska ture.')
    return dt


def _tour_for(user, tour_pk):
    """Tura na kojoj je korisnik suučesnik ili vodič, prije kraja; inače 404."""
    tour = Tour.objects.select_related('club', 'organizer').filter(pk=tour_pk).first()
    if tour is None or not can_see_participants(user, tour) or tour_end(tour) + KEEP_AFTER < timezone.now():
        raise Http404
    return tour


def _on_tour(tour):
    """Q za korisnike koji su na turi: aktivna prijava ili odobren vodič (polje = putanja do korisnika)."""
    regs = TourRegistration.objects.filter(tour=tour, status__in=ACTIVE).values('user')
    guides = TourGuide.objects.filter(tour=tour, status=TourGuide.Status.APPROVED).values('user')
    return regs, guides


def _is_on_tour(tour, user_id):
    regs, guides = _on_tour(tour)
    return regs.filter(user=user_id).exists() or guides.filter(user=user_id).exists()


def _visible_rides(tour):
    """Oglasi čiji je vlasnik još na turi (odjavljeni se ne prikazuju, a purge ih briše)."""
    regs, guides = _on_tour(tour)
    return (Ride.objects.filter(tour=tour).filter(Q(owner__in=regs) | Q(owner__in=guides))
            .select_related('owner'))


def _ride(user, ride_pk, tour_pk, lock=False):
    tour = _tour_for(user, tour_pk)
    qs = _visible_rides(tour)
    if lock:
        qs = qs.select_for_update()
    ride = qs.filter(pk=ride_pk).first()
    if ride is None:
        raise Http404
    return tour, ride


def _accepted(ride):
    return ride.joins.filter(status=RideJoin.Status.ACCEPTED)


def in_thread(user, ride):
    return ride.owner_id == user.pk or _accepted(ride).filter(user=user).exists()


def listing(user, tour_pk):
    tour = _tour_for(user, tour_pk)
    rides = list(_visible_rides(tour).annotate(
        taken=Count('joins', filter=Q(joins__status=RideJoin.Status.ACCEPTED)))
        .select_related('owner').prefetch_related(Prefetch('messages', queryset=RideMessage.objects.select_related('author'))))
    joins = {}
    for j in RideJoin.objects.filter(ride__in=rides).select_related('user').order_by('created_at'):
        joins.setdefault(j.ride_id, []).append(j)
    who = persons([r.owner for r in rides] + [j.user for js in joins.values() for j in js]
                  + [m.author for r in rides for m in r.messages.all()], user)
    out = []
    for r in rides:
        mine = r.owner_id == user.pk
        my_join = next((j for j in joins.get(r.pk, []) if j.user_id == user.pk), None)
        item = {
            'id': r.pk, 'kind': r.kind, 'kindLabel': r.get_kind_display(), 'owner': public_name(r.owner),
            'ownerUser': who[r.owner_id], 'mine': mine, 'fromPlace': r.from_place, 'note': r.note, 'seats': r.seats, 'taken': r.taken,
            'departAt': r.depart_at.isoformat() if r.depart_at else None,
            'myJoin': {'id': my_join.pk, 'status': my_join.status, 'label': my_join.get_status_display()} if my_join else None,
        }
        accepted = [j for j in joins.get(r.pk, []) if j.status == RideJoin.Status.ACCEPTED]
        if mine:
            item['joins'] = [{'id': j.pk, 'name': public_name(j.user), 'user': who[j.user_id], 'status': j.status,
                              'label': j.get_status_display()} for j in joins.get(r.pk, [])]
        if mine or (my_join and my_join.status == RideJoin.Status.ACCEPTED):
            item['people'] = [public_name(r.owner)] + [public_name(j.user) for j in accepted]
            item['members'] = [who[r.owner_id]] + [who[j.user_id] for j in accepted]
            item['messages'] = [{'id': m.pk, 'author': public_name(m.author), 'authorUser': who[m.author_id],
                                 'mine': m.author_id == user.pk, 'text': m.text, 'at': m.created_at.isoformat()}
                                for m in r.messages.all()]
        out.append(item)
    return {
        'tour': {'id': tour.pk, 'name': tour.name, 'startAt': tour.start_at.isoformat()},
        'canPost': tour_end(tour) > timezone.now() and not any(r.owner_id == user.pk for r in rides),
        'rides': out,
    }


def create(user, tour_pk, data):
    tour = _tour_for(user, tour_pk)
    if tour_end(tour) < timezone.now():
        raise RideError('Tura je završena.')
    kind = data.get('kind')
    if kind not in Ride.Kind.values:
        raise RideError('Izaberite „Nudim prevoz“ ili „Trebam prevoz“.')
    seats = data.get('seats')
    if not isinstance(seats, int) or isinstance(seats, bool) or not 1 <= seats <= 8:
        raise RideError('Broj mjesta mora biti od 1 do 8.')
    fields = {
        'kind': kind, 'seats': seats,
        'from_place': _text(data.get('fromPlace'), 80, 'Odakle', required=True),
        'note': _text(data.get('note'), 300, 'Napomena', multiline=True),
        'depart_at': _depart(data.get('departAt'), tour),
    }
    try:
        with transaction.atomic():
            ride = Ride.objects.create(tour=tour, owner=user, **fields)
    except IntegrityError as e:
        raise RideError('Već imate oglas za ovu turu. Uklonite ga pa objavite novi.') from e
    return ride


def remove(user, tour_pk, ride_pk):
    _, ride = _ride(user, ride_pk, tour_pk)
    if ride.owner_id != user.pk:
        raise Http404
    ride.delete()


def join(user, tour_pk, ride_pk):
    with transaction.atomic():
        tour, ride = _ride(user, ride_pk, tour_pk, lock=True)
        if ride.owner_id == user.pk:
            raise RideError('Ne možete se javiti na vlastiti oglas.')
        if tour_end(tour) < timezone.now():
            raise RideError('Tura je završena.')
        if ride.kind == Ride.Kind.OFFER and _accepted(ride).count() >= ride.seats:
            raise RideError('Nema više slobodnih mjesta.')
        j, created = RideJoin.objects.get_or_create(ride=ride, user=user)
        if not created:
            if j.status == RideJoin.Status.DECLINED:
                raise RideError('Autor oglasa je već odgovorio na vaše javljanje.')
            raise RideError('Već ste se javili na ovaj oglas.')
    from . import events
    events.join_requested(ride, user)
    return j


def withdraw(user, tour_pk, ride_pk):
    _, ride = _ride(user, ride_pk, tour_pk)
    deleted, _ = RideJoin.objects.filter(ride=ride, user=user).delete()
    if not deleted:
        raise Http404


def decide(user, tour_pk, ride_pk, join_pk, accept):
    if not isinstance(accept, bool):
        raise RideError('Odluka nije ispravna.')
    with transaction.atomic():
        _, ride = _ride(user, ride_pk, tour_pk, lock=True)
        if ride.owner_id != user.pk:
            raise Http404
        j = ride.joins.select_related('user').filter(pk=join_pk).first()
        if j is None:
            raise Http404
        if j.status != RideJoin.Status.PENDING:
            raise RideError('Odgovor je već dat.')
        if accept and ride.kind == Ride.Kind.OFFER and _accepted(ride).count() >= ride.seats:
            raise RideError('Sva mjesta su već popunjena.')
        j.status = RideJoin.Status.ACCEPTED if accept else RideJoin.Status.DECLINED
        j.decided_at = timezone.now()
        j.save(update_fields=['status', 'decided_at'])
    from . import events
    events.join_decided(ride, j)
    return j


def post_message(user, tour_pk, ride_pk, text):
    text = _text(text, 500, 'Poruka', required=True, multiline=True)
    _, ride = _ride(user, ride_pk, tour_pk)
    if not in_thread(user, ride):
        raise Http404
    if ride.messages.count() >= MAX_MESSAGES:
        raise RideError('Dosegnut je najveći broj poruka za ovaj oglas.')
    msg = RideMessage.objects.create(ride=ride, author=user, text=text)
    from . import events
    events.message_posted(ride, user)
    return msg


def purge(now=None):
    """Briše prevoz završenih (dan nakon kraja) i otkazanih tura i oglase vlasnika koji više nisu
    na turi. Pokreće se iz `send_notifications` (svake minute u servisu notifier)."""
    now = now or timezone.now()
    removed = 0
    for ride in Ride.objects.select_related('tour').iterator():
        t = ride.tour
        gone = (t.status == Tour.Status.CANCELLED or tour_end(t) + KEEP_AFTER < now
                or not _is_on_tour(t, ride.owner_id))
        if gone:
            ride.delete()
            removed += 1
    # javljanja korisnika koji više nisu na turi
    for j in RideJoin.objects.select_related('ride__tour').iterator():
        if not _is_on_tour(j.ride.tour, j.user_id):
            j.delete()
    return removed
