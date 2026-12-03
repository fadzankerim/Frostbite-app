"""Kalendar (.ics): ispravan iCalendar, escapovan korisnički tekst, samo javne ture."""
from datetime import datetime
from zoneinfo import ZoneInfo

from django.test import Client, override_settings
from django.urls import reverse
from django.utils import timezone

from panel.test_base import Base

from urllib.parse import parse_qs, urlsplit

from .ics import calendar_links, escape_text, fold, tour_ics
from .models import Tour


@override_settings(FROSTBITE_PUBLIC_URL='https://frostbite.example')
class CalendarTests(Base):
    def test_escape_and_fold(self):
        self.assertEqual(escape_text('a;b,c\\d\ne\x07'), 'a\\;b\\,c\\\\d\\ne')
        long = 'X' * 70 + 'ččč'
        folded = fold(long)
        for part in folded.split('\r\n'):
            self.assertLessEqual(len(part.encode('utf-8')), 75)
        self.assertEqual(folded.replace('\r\n ', ''), long)

    def test_event_content(self):
        start = timezone.make_aware(datetime(2030, 6, 15, 7, 30), ZoneInfo('Europe/Sarajevo'))
        t = self.tour(self.A, name='Vlašić; Paljenik, "vrh"\r\nBEGIN:VEVENT', start_at=start,
                      registration_deadline=start, duration_h=5, meeting_point='Parking, Babanovac')
        ics = tour_ics(t)
        self.assertTrue(ics.startswith('BEGIN:VCALENDAR\r\n'))
        self.assertIn('DTSTART:20300615T053000Z\r\n', ics)              # UTC (ljetno vrijeme +2)
        self.assertIn('DTEND:20300615T103000Z\r\n', ics)
        self.assertIn(f'UID:tura-{t.pk}@frostbite.example', ics)
        self.assertIn('SUMMARY:Vlašić\\; Paljenik\\, "vrh"\\nBEGIN:VEVENT\r\n', ics)
        self.assertEqual(ics.count('\r\nBEGIN:VEVENT\r\n'), 1)             # korisnički tekst ne otvara novi događaj
        self.assertIn('LOCATION:Parking\\, Babanovac', ics)
        self.assertIn(f'URL:https://frostbite.example/ture/{t.pk}', ics)

    def test_endpoint_only_public_tours(self):
        c = Client()
        r = c.get(reverse('api_tours:calendar', args=[self.tA.pk]))
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r['Content-Type'], 'text/calendar; charset=utf-8')
        self.assertIn('attachment', r['Content-Disposition'])
        draft = self.tour(self.A, status=Tour.Status.DRAFT)
        self.assertEqual(c.get(reverse('api_tours:calendar', args=[draft.pk])).status_code, 404)
        self.assertEqual(c.get(reverse('api_tours:calendar', args=[999999])).status_code, 404)
        self.assertEqual(c.post(reverse('api_tours:calendar', args=[self.tA.pk])).status_code, 405)

    def test_calendar_links(self):
        start = timezone.make_aware(datetime(2030, 6, 15, 7, 30), ZoneInfo('Europe/Sarajevo'))
        t = self.tour(self.A, name='Vlašić & "vrh"\x07', start_at=start, registration_deadline=start,
                      duration_h=5, meeting_point='Parking, Babanovac')
        links = calendar_links(t)
        g = urlsplit(links['google'])
        self.assertEqual(f'{g.scheme}://{g.netloc}{g.path}', 'https://calendar.google.com/calendar/render')
        q = {k: v[0] for k, v in parse_qs(g.query).items()}
        self.assertEqual(q['text'], 'Vlašić & "vrh"')                      # kontrolni znakovi uklonjeni, & ostaje u vrijednosti
        self.assertEqual(q['dates'], '20300615T053000Z/20300615T103000Z')
        self.assertEqual(q['location'], 'Parking, Babanovac')
        self.assertIn(f'https://frostbite.example/ture/{t.pk}', q['details'])
        o = urlsplit(links['outlook'])
        self.assertEqual(f'{o.scheme}://{o.netloc}{o.path}', 'https://outlook.live.com/calendar/0/deeplink/compose')
        q = {k: v[0] for k, v in parse_qs(o.query).items()}
        self.assertEqual((q['startdt'], q['enddt']), ('2030-06-15T05:30:00Z', '2030-06-15T10:30:00Z'))
        self.assertEqual(links['ics'], f'/api/tours/{t.pk}/calendar.ics')

    def test_links_in_tour_detail(self):
        d = Client().get(reverse('api_tours:detail', args=[self.tA.pk])).json()
        self.assertTrue(d['calendar']['google'].startswith('https://calendar.google.com/'))
