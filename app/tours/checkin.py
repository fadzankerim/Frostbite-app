"""QR kod za prisustvo: planinar pokaže kod, vodič ga skenira (panel/guide_service.check_in).

Sadržaj koda je potpisan (Django signing, SECRET_KEY): "fbp:<id prijave>.<id korisnika>:<potpis>".
Nema ličnih podataka ni podataka o turi; bez ključa se ne može napraviti kod za tuđu prijavu.
Kod je stalan za istu prijavu, pa planinar može napraviti snimak ekrana prije polaska (na terenu
često nema signala). Važi samo kod odobrenog vodiča te ture, dok je evidencija prisustva otvorena.
"""
from datetime import timedelta

from django.core import signing
from django.utils import timezone

from .models import Tour, TourRegistration

SALT = 'frostbite.prisustvo.qr'
PREFIX = 'fbp:'
SHOW_DAYS_BEFORE = 7            # kod se prikazuje sedmicu prije polaska
MAX_LEN = 200


def token(reg):
    return signing.Signer(salt=SALT).sign(f'{PREFIX}{reg.pk}.{reg.user_id}')


def read(value):
    """-> (registration_id, user_id) ili None za neispravan ili tuđi (nepotpisan) kod."""
    if not isinstance(value, str) or not value.startswith(PREFIX) or len(value) > MAX_LEN:
        return None
    try:
        raw = signing.Signer(salt=SALT).unsign(value.strip())
    except signing.BadSignature:
        return None
    reg_id, _, user_id = raw[len(PREFIX):].partition('.')
    if not (reg_id.isdigit() and user_id.isdigit()):
        return None
    return int(reg_id), int(user_id)


def state(reg, now=None):
    """Podaci za "Moje prijave": kod se prikazuje za aktivnu prijavu od SHOW_DAYS_BEFORE dana prije
    polaska do kraja ture. None ako kod nije potreban."""
    now = now or timezone.now()
    tour = reg.tour
    if reg.status != TourRegistration.Status.REGISTERED or tour.status not in (Tour.Status.PUBLISHED, Tour.Status.CLOSED):
        return None
    end = tour.start_at + timedelta(hours=float(tour.duration_h))
    if not (tour.start_at - timedelta(days=SHOW_DAYS_BEFORE) <= now <= end):
        return None
    return {'token': token(reg), 'present': reg.attendance == TourRegistration.Attendance.PRESENT}
