"""Tura kao događaj u kalendaru (iCalendar, RFC 5545): "Dodaj u kalendar" za Google, Apple, Outlook.
Samo javne ture (isti upit kao detalji ture). Sav tekst je korisnički unos, pa se escapuje po
RFC-u (\\ ; , i novi red) i uklanjaju se kontrolni znakovi; redovi se lome na 75 okteta."""
import re
from urllib.parse import urlencode
from datetime import timedelta, timezone as dt_timezone

from django.conf import settings
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.http import require_GET

from .queries import public_tours

_CONTROL = re.compile(r'[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]')
UTC_FORMAT = '%Y%m%dT%H%M%SZ'
GOOGLE_CALENDAR = 'https://calendar.google.com/calendar/render'
OUTLOOK_CALENDAR = 'https://outlook.live.com/calendar/0/deeplink/compose'


def escape_text(value):
    value = _CONTROL.sub('', str(value or '')).replace('\r\n', '\n').replace('\r', '\n')
    return value.replace('\\', '\\\\').replace(';', '\\;').replace(',', '\\,').replace('\n', '\\n')


def fold(line):
    """Lomi red na najviše 75 okteta (UTF-8), ne usred višebajtnog znaka; nastavak počinje razmakom."""
    out, current = [], b''
    for ch in line:
        b = ch.encode('utf-8')
        if len(current) + len(b) > (75 if not out else 74):
            out.append(current.decode('utf-8'))
            current = b''
        current += b
    out.append(current.decode('utf-8'))
    return '\r\n '.join(out)


def utc(dt):
    return dt.astimezone(dt_timezone.utc).strftime(UTC_FORMAT)


def _event(tour):
    """Zajednički podaci događaja za .ics i linkove kalendara: (url ture, kraj, opis)."""
    base = settings.FROSTBITE_PUBLIC_URL.rstrip('/')
    url = f'{base}/ture/{tour.pk}'
    end = tour.start_at + timedelta(hours=float(tour.duration_h or 1) or 1)
    desc = '\n'.join(filter(None, [
        f'Društvo: {tour.club.name}' if tour.club_id else f'Vodič: {tour.host_name}',
        f'Težina: {tour.get_difficulty_display()} · {tour.length_km} km · uspon {tour.elevation_gain_m} m',
        f'Okupljanje: {tour.meeting_point}',
        f'Potrebna oprema: {tour.required_equipment}' if tour.required_equipment else '',
        f'Detalji i odjava: {url}',
    ]))
    return url, end, desc


def calendar_links(tour):
    """Linkovi "Dodaj u kalendar" za javnu turu: Google i Outlook.com (otvaraju se tek na klik
    korisnika, tada te usluge dobiju naziv, vrijeme, mjesto i opis ture) i .ics za Apple i ostale."""
    url, end, desc = _event(tour)
    text = lambda v: _CONTROL.sub('', str(v or ''))       # noqa: E731
    google = urlencode({
        'action': 'TEMPLATE', 'text': text(tour.name), 'dates': f'{utc(tour.start_at)}/{utc(end)}',
        'details': text(desc), 'location': text(tour.meeting_point),
    })
    outlook = urlencode({
        'path': '/calendar/action/compose', 'rru': 'addevent', 'subject': text(tour.name),
        'startdt': tour.start_at.astimezone(dt_timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'enddt': end.astimezone(dt_timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'body': text(desc), 'location': text(tour.meeting_point),
    })
    return {
        'google': f'{GOOGLE_CALENDAR}?{google}',
        'outlook': f'{OUTLOOK_CALENDAR}?{outlook}',
        'ics': f'/api/tours/{tour.pk}/calendar.ics',
    }


def tour_ics(tour, now=None):
    base = settings.FROSTBITE_PUBLIC_URL.rstrip('/')
    url, end, desc = _event(tour)
    host = re.sub(r'^https?://', '', base).split('/')[0] or 'frostbite'
    lines = [
        'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Frostbite//Ture//BS', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
        'BEGIN:VEVENT',
        f'UID:tura-{tour.pk}@{host}',
        f'DTSTAMP:{utc(now or timezone.now())}',
        f'DTSTART:{utc(tour.start_at)}',
        f'DTEND:{utc(end)}',
        f'SUMMARY:{escape_text(tour.name)}',
        f'LOCATION:{escape_text(tour.meeting_point)}',
        f'DESCRIPTION:{escape_text(desc)}',
        f'URL:{url}',
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT12H', f'DESCRIPTION:{escape_text("Sutra: " + tour.name)}', 'END:VALARM',
        'END:VEVENT', 'END:VCALENDAR',
    ]
    return '\r\n'.join(fold(line) for line in lines) + '\r\n'


@require_GET
def tour_calendar(request, pk):
    tour = get_object_or_404(public_tours(), pk=pk)
    resp = HttpResponse(tour_ics(tour), content_type='text/calendar; charset=utf-8')
    resp['Content-Disposition'] = f'attachment; filename="frostbite-tura-{tour.pk}.ics"'
    resp['Cache-Control'] = 'no-store'
    return resp
