"""Kalendar vodiča: ture koje vodi, prijave za vođenje i ture bez vodiča, po mjesecima."""
from datetime import datetime, timedelta

from django.urls import reverse
from django.utils import timezone

from tours.models import Tour, TourGuide, TourRegistration

from .test_base import Base


def at(y, m, d, h=8):
    return timezone.make_aware(datetime(y, m, d, h))


class GuideCalendarTests(Base):
    def setUp(self):
        super().setUp()
        self.year = timezone.localdate().year + 1          # uvijek u budućnosti
        Tour.objects.filter(pk=self.tA.pk).update(start_at=at(self.year, 3, 14), registration_deadline=at(self.year, 3, 13))

    def get(self, month=None, user=None):
        self.client.force_login(user or self.guideA)
        url = reverse('api_guide:calendar') + (f'?month={month}' if month is not None else '')
        return self.client.get(url)

    def test_month_with_roles(self):
        y = self.year
        applied = self.tour(self.A, name='Prijavljen', start_at=at(y, 3, 20), registration_deadline=at(y, 3, 19))
        TourGuide.objects.create(tour=applied, user=self.guideA)
        self.tour(self.A, name='Bez vodiča', start_at=at(y, 3, 31, 23), registration_deadline=at(y, 3, 30))
        self.tour(self.A, name='April', start_at=at(y, 4, 1, 7), registration_deadline=at(y, 3, 30))
        self.tour(self.B, name='Tuđe društvo', start_at=at(y, 3, 10), registration_deadline=at(y, 3, 9))
        taken = self.tour(self.A, name='Vodi drugi', start_at=at(y, 3, 5), registration_deadline=at(y, 3, 4))
        TourGuide.objects.create(tour=taken, user=self.guideA2, status=TourGuide.Status.APPROVED)

        d = self.get(f'{y}-03').json()
        self.assertEqual(d['month'], f'{y}-03')
        self.assertEqual([(t['name'], t['role']) for t in d['tours']],
                         [('Tura PD A', 'led'), ('Prijavljen', 'applied'), ('Bez vodiča', 'open')])
        led, _, opened = d['tours']
        self.assertEqual((led['canOpen'], led['canApply'], opened['canApply']), (True, False, True))
        self.assertEqual(d['summary'], {'led': 1, 'km': 5.0, 'elevation': 100})
        self.assertNotIn('participants', led)
        self.assertEqual([t['name'] for t in self.get(f'{y}-04').json()['tours']], ['April'])   # 1.4. u 7 h po Sarajevu

    def test_past_and_cancelled(self):
        past = timezone.now() - timedelta(days=40)
        Tour.objects.filter(pk=self.tA.pk).update(start_at=past, registration_deadline=past - timedelta(days=1),
                                                  status=Tour.Status.DONE)
        local = timezone.localtime(past)
        t = self.get(f'{local.year}-{local.month:02d}').json()['tours'][0]
        self.assertEqual((t['role'], t['canOpen']), ('led', False))        # lični podaci više nisu dostupni
        Tour.objects.filter(pk=self.tA.pk).update(status=Tour.Status.CANCELLED)
        d = self.get(f'{local.year}-{local.month:02d}').json()
        self.assertEqual((d['tours'][0]['status']['code'], d['summary']['led']), ('OTKAZANA', 0))

    def test_default_month_and_validation(self):
        today = timezone.localdate()
        self.assertEqual(self.get().json()['month'], f'{today.year}-{today.month:02d}')
        for bad in ['2026-13', '2026-1', 'x', '1999-12', '2026-00', '']:
            self.assertEqual(self.get(bad).status_code, 400, bad)

    def test_only_guides(self):
        for u in [self.hiker, self.adminA]:
            self.assertEqual(self.get(user=u).status_code, 403)
        self.client.logout()
        self.assertEqual(self.client.get(reverse('api_guide:calendar')).status_code, 403)

    def test_fill_and_region(self):
        Tour.objects.filter(pk=self.tA.pk).update(region='Bjelašnica', max_participants=1)
        TourRegistration.objects.create(tour=self.tA, user=self.adminB, status=TourRegistration.Status.WAITLIST)
        t = self.get(f'{self.year}-03').json()['tours'][0]
        self.assertEqual((t['region'], t['maxParticipants'], t['taken'], t['waiting']), ('Bjelašnica', 1, 1, 1))


class ClubCalendarTests(Base):
    def setUp(self):
        super().setUp()
        self.year = timezone.localdate().year + 1
        Tour.objects.filter(pk=self.tA.pk).update(start_at=at(self.year, 5, 9), registration_deadline=at(self.year, 5, 8))

    def get(self, month=None, user=None, club=None):
        self.client.force_login(user or self.adminA)
        url = reverse('api_manage:calendar', args=[(club or self.A).pk]) + (f'?month={month}' if month is not None else '')
        return self.client.get(url)

    def test_month(self):
        y = self.year
        self.tour(self.A, name='Nacrt', start_at=at(y, 5, 20), registration_deadline=at(y, 5, 19), status=Tour.Status.DRAFT)
        self.tour(self.A, name='Bez vodiča', start_at=at(y, 5, 21), registration_deadline=at(y, 5, 20))
        self.tour(self.A, name='Juni', start_at=at(y, 6, 1), registration_deadline=at(y, 5, 30))
        d = self.get(f'{y}-05').json()
        self.assertEqual([t['name'] for t in d['tours']], ['Tura PD A', 'Nacrt', 'Bez vodiča'])
        first = d['tours'][0]
        self.assertEqual((first['taken'], first['guides'], first['maxParticipants']), (1, ['VodicA Test'], 10))
        self.assertEqual(d['summary'], {'tours': 2, 'taken': 1, 'capacity': 20, 'noGuide': 1})

    def test_access(self):
        self.assertEqual(self.get(club=self.B).status_code, 404)          # tuđe društvo
        self.assertEqual(self.get(user=self.guideA).status_code, 404)
        self.assertEqual(self.get('2026-13').status_code, 400)
