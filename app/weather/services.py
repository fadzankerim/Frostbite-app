"""Vremenska prognoza za dan i mjesto ture (polazna tačka rute), s kešom na serveru.

- Pregledač nikad ne zove vanjski servis: CSP ostaje strog, a IP posjetioca ne ide trećoj strani.
- Lokacija je prva tačka rute, zaokružena na 2 decimale (~1 km): više tura dijeli isti keš.
- Vanjski servis se zove najviše jednom do isteka keša; nakon greške se čeka RETRY prije novog
  pokušaja, a do tada se prikazuje zadnja uspješna prognoza (ako postoji).
- Bez WEATHER_USER_AGENT nema vanjskih poziva (suhi režim); keš se i dalje čita.
- Pozivalac je već provjerio da korisnik smije vidjeti turu (javna tura, vodič, admin društva).
"""
import logging
from datetime import datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

from django.conf import settings
from django.db.models import Q
from django.utils import timezone

from . import client
from .models import Forecast
from .symbols import describe

log = logging.getLogger(__name__)

HORIZON = timedelta(days=9)            # MET daje ~9-10 dana; dalje od toga prognoza nije korisna
RETRY = timedelta(minutes=10)
FETCH_LOCK = timedelta(seconds=30)    # duže od timeouta klijenta; poslije toga može ponovo drugi zahtjev
MAX_WINDOW = timedelta(hours=72)       # višednevne ture: prikazuju se prva 3 dana
MAX_POINTS = 24
SOURCE = {'name': 'MET Norway', 'license': 'CC BY 4.0', 'url': 'https://www.met.no/en'}

# pragovi upozorenja (planinarski uslovi; vjetar je na tlu, na grebenima je jači)
WIND_STRONG = 12.0      # m/s, ~43 km/h
COLD = -10.0
HOT = 30.0
PRECIP_HEAVY = 10.0     # mm u terminu ture


def _round(v):
    return Decimal(str(v)).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)


def location(tour):
    route = tour.route
    if isinstance(route, list) and len(route) >= 2:
        lat, lng = route[0]
        return _round(lat), _round(lng)
    return None


def _cached_series(lat, lng, now):
    """Serija iz keša; po potrebi osvježava preko MET-a. Vraća (series, updated_at) ili (None, None)."""
    row = Forecast.objects.filter(lat=lat, lng=lng).first()
    stale = row is None or row.expires_at <= now
    blocked = row is not None and row.retry_after is not None and row.retry_after > now
    if stale and settings.WEATHER_USER_AGENT and not blocked:
        if row is None:
            row, _ = Forecast.objects.get_or_create(lat=lat, lng=lng)
        # samo jedan zahtjev zove MET: uslovni UPDATE uspije tačno jednom, ostali do kraja tog poziva
        # prikazuju keš (ili prognozu bez podataka), umjesto da svi čekaju isti spori vanjski poziv
        claimed = (Forecast.objects.filter(pk=row.pk).filter(Q(retry_after__isnull=True) | Q(retry_after__lte=now))
                   .update(retry_after=now + FETCH_LOCK))
        if not claimed:
            return (row.series, row.fetched_at) if row.series else (None, None)
        try:
            series, expires, last_modified = client.fetch(float(lat), float(lng), row.last_modified if row.series else '')
        except client.WeatherUnavailable as e:
            log.warning('Prognoza nije dostupna (%s, %s): %s', lat, lng, e)
            row.retry_after = now + RETRY
            row.save(update_fields=['retry_after'])
        else:
            if series is not None:
                row.series, row.fetched_at = series, now
            row.expires_at, row.last_modified, row.retry_after = expires, last_modified, None
            row.save()
    return (row.series, row.fetched_at) if row is not None and row.series else (None, None)


def _summary(points):
    temps = [p['temp'] for p in points]
    winds = [p['wind'] for p in points if p['wind'] is not None]
    precip = round(sum(p['precip'] for p in points), 1)
    worst = max(points, key=lambda p: p['severity'])
    warnings = []
    if any(p['kind'] == 'thunder' for p in points):
        warnings.append({'code': 'thunder', 'text': 'Moguća grmljavina: izbjegavati grebene i vrhove.'})
    if winds and max(winds) >= WIND_STRONG:
        warnings.append({'code': 'wind', 'text': f'Jak vjetar (do {max(winds):.0f} m/s), na grebenima još jači.'})
    if precip >= PRECIP_HEAVY:
        warnings.append({'code': 'precip', 'text': f'Obilne padavine ({precip:.0f} mm u terminu ture).'})
    if min(temps) <= COLD:
        warnings.append({'code': 'cold', 'text': f'Jaka hladnoća (do {min(temps):.0f} °C), uz vjetar osjećaj još hladniji.'})
    if max(temps) >= HOT:
        warnings.append({'code': 'heat', 'text': f'Vrućina (do {max(temps):.0f} °C): više vode, raniji polazak.'})
    if any(p['kind'] == 'fog' for p in points):
        warnings.append({'code': 'fog', 'text': 'Magla: slaba vidljivost, orijentacija po GPS tragu.'})
    return {
        'tempMin': min(temps), 'tempMax': max(temps), 'windMax': max(winds) if winds else None,
        'precip': precip, 'kind': worst['kind'], 'label': worst['label'], 'warnings': warnings,
    }


def tour_weather(tour, now=None):
    """Prognoza za termin ture ili razlog zašto je nema (`reason`)."""
    now = now or timezone.now()
    start = tour.start_at
    end = start + min(timedelta(hours=float(tour.duration_h)), MAX_WINDOW)
    base = {'source': SOURCE}
    loc = location(tour)
    if loc is None:
        return {**base, 'available': False, 'reason': 'no_location'}
    if end < now:
        return {**base, 'available': False, 'reason': 'past'}
    if start > now + HORIZON:
        return {**base, 'available': False, 'reason': 'later', 'availableFrom': (start - HORIZON).isoformat()}
    series, updated = _cached_series(*loc, now)
    if not series:
        return {**base, 'available': False, 'reason': 'unavailable'}
    points = []
    for p in series:
        t = datetime.fromisoformat(p['t'])
        # tačka pokriva [t, t + hours); uzimamo one koje se preklapaju s terminom ture
        if t + timedelta(hours=p['hours']) > start and t < end:
            points.append({**p, **describe(p['symbol'])})
    if not points:
        return {**base, 'available': False, 'reason': 'later', 'availableFrom': None}
    if len(points) > MAX_POINTS:
        step = -(-len(points) // MAX_POINTS)
        shown = points[::step]
    else:
        shown = points
    return {
        **base, 'available': True,
        'location': {'lat': float(loc[0]), 'lng': float(loc[1])},
        'updatedAt': updated.isoformat() if updated else None,
        'summary': _summary(points),
        'points': [{'time': p['t'], 'temp': p['temp'], 'wind': p['wind'], 'windFrom': p['dir'], 'precip': p['precip'],
                    'hours': p['hours'], 'kind': p['kind'], 'label': p['label'], 'night': p['night']} for p in shown],
    }
