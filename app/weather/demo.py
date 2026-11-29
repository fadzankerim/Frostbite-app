"""Sintetička prognoza za demo i E2E podatke (bez mreže). Red je odmah istekao, pa ga uz
postavljen WEATHER_USER_AGENT prvi zahtjev zamijeni stvarnom prognozom; u suhom režimu se prikazuje."""
from datetime import timedelta

from django.utils import timezone

from tours.models import Tour

from .models import Forecast
from .services import HORIZON, location

# satni uzorak: (temperatura, vjetar m/s, padavine mm, simbol)
PATTERN = [(-4, 6, 0, 'partlycloudy_day'), (-3, 9, 0, 'cloudy'), (-2, 13, 0.4, 'lightsnowshowers_day'),
           (-2, 14, 1.2, 'snowshowers_day'), (-1, 11, 0.6, 'lightsnow'), (0, 8, 0, 'cloudy')]


def seed_forecasts():
    now = timezone.now()
    for tour in Tour.objects.filter(status=Tour.Status.PUBLISHED, start_at__gte=now, start_at__lte=now + HORIZON):
        loc = location(tour)
        if loc is None:
            continue
        first = tour.start_at.replace(minute=0, second=0, microsecond=0) - timedelta(hours=1)
        hours = int(float(tour.duration_h)) + 3
        series = [{'t': (first + timedelta(hours=h)).isoformat(), 'temp': float(PATTERN[h % 6][0]),
                   'wind': float(PATTERN[h % 6][1]), 'dir': 315.0, 'precip': float(PATTERN[h % 6][2]),
                   'hours': 1, 'symbol': PATTERN[h % 6][3]} for h in range(hours)]
        Forecast.objects.update_or_create(lat=loc[0], lng=loc[1], defaults={
            'series': series, 'fetched_at': now, 'expires_at': now, 'last_modified': '', 'retry_after': None})
