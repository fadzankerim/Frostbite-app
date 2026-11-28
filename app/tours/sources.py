"""Izvor prijave na turu (?izvor= u linku iz objave ili dijeljenja). Služi samo za zbirnu analitiku
društva: koja mreža donosi prijave. Bez kolačića i praćenja; nepoznata vrijednost je "direktno"."""
from datetime import timedelta

from django.db.models import Count
from django.utils import timezone

SOURCES = {
    'facebook': 'Facebook',
    'instagram': 'Instagram',
    'whatsapp': 'WhatsApp',
    'viber': 'Viber',
    'email': 'Email',
}
DIRECT_LABEL = 'Direktno ili nepoznato'
WINDOW = timedelta(days=90)


def clean_source(value):
    return value if isinstance(value, str) and value in SOURCES else ''


def source_counts(registrations):
    """[{code, label, count}] za sve izvore (i direktno), u stalnom redoslijedu; samo brojevi."""
    from .models import TourRegistration
    rows = dict(registrations.exclude(status=TourRegistration.Status.CANCELLED)
                .values_list('source').annotate(c=Count('id')).values_list('source', 'c'))
    out = [{'code': code, 'label': label, 'count': rows.get(code, 0)} for code, label in SOURCES.items()]
    out.append({'code': 'direktno', 'label': DIRECT_LABEL, 'count': sum(c for s, c in rows.items() if s not in SOURCES)})
    return out


def club_source_counts(club, now=None):
    """Prijave na ture društva u posljednjih 90 dana, po izvoru."""
    from .models import TourRegistration
    since = (now or timezone.now()) - WINDOW
    return source_counts(TourRegistration.objects.filter(tour__club=club, created_at__gte=since))
