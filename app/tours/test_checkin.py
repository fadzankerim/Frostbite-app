"""QR kod za prisustvo: potpisan kod, prikaz planinaru, skeniranje kod vodiča."""
import json
from datetime import timedelta

from django.test import Client
from django.urls import reverse
from django.utils import timezone

from audit.models import AuditLog
from panel.test_base import Base

from . import checkin
from .models import Tour, TourRegistration


class CheckinTests(Base):
    def setUp(self):
        super().setUp()
        self.c = Client()
        start = timezone.now() + timedelta(hours=2)          # evidencija je otvorena (12 h prije)
        Tour.objects.filter(pk=self.tA.pk).update(start_at=start, registration_deadline=start - timedelta(days=1),
                                                  status=Tour.Status.CLOSED)
        self.code = checkin.token(self.reg)

    def scan(self, code, tour=None, user=None):
        self.c.force_login(user or self.guideA)
        return self.c.post(reverse('api_guide:checkin', args=[(tour or self.tA).pk]), json.dumps({'code': code}),
                           content_type='application/json')

    def test_token_roundtrip_and_tampering(self):
        self.assertTrue(self.code.startswith('fbp:'))
        self.assertEqual(checkin.read(self.code), (self.reg.pk, self.hiker.pk))
        forged = f'fbp:{self.reg.pk + 1}.{self.hiker.pk}:' + self.code.rsplit(':', 1)[1]
        for bad in [forged, self.code[:-1] + ('A' if self.code[-1] != 'A' else 'B'), 'https://primjer.ba', '', None, 5,
                    'fbp:' + 'x' * 300]:
            self.assertIsNone(checkin.read(bad), bad)

    def test_hiker_sees_code_only_when_relevant(self):
        self.c.force_login(self.hiker)
        item = self.c.get(reverse('api_me:registrations')).json()['upcoming'][0]
        self.assertEqual(item['checkin'], {'token': self.code, 'present': False})
        far = timezone.now() + timedelta(days=10)
        Tour.objects.filter(pk=self.tA.pk).update(start_at=far, registration_deadline=far - timedelta(days=1))
        self.assertNotIn('checkin', self.c.get(reverse('api_me:registrations')).json()['upcoming'][0])
        TourRegistration.objects.filter(pk=self.reg.pk).update(status=TourRegistration.Status.WAITLIST)
        soon = timezone.now() + timedelta(hours=2)
        Tour.objects.filter(pk=self.tA.pk).update(start_at=soon, registration_deadline=soon - timedelta(days=1))
        self.assertNotIn('checkin', self.c.get(reverse('api_me:registrations')).json()['upcoming'][0])

    def test_guide_scans_and_marks_present_once(self):
        other = TourRegistration.objects.create(tour=self.tA, user=self.guideA2)
        r = self.scan(self.code)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual((r.json()['registrationId'], r.json()['already']), (self.reg.pk, False))
        self.assertIn('Planinar Test', r.json()['name'])
        self.reg.refresh_from_db(); other.refresh_from_db()
        self.assertEqual((self.reg.attendance, other.attendance), ('PRISUSTVOVAO', ''))     # ostali netaknuti
        self.assertTrue(self.scan(self.code).json()['already'])
        self.assertEqual(AuditLog.objects.filter(action='TURA_PRISUSTVO_QR').count(), 1)
        self.c.force_login(self.hiker)
        self.assertTrue(self.c.get(reverse('api_me:registrations')).json()['upcoming'][0]['checkin']['present'])

    def test_rejections(self):
        self.assertEqual(self.scan('neki drugi qr').status_code, 400)
        # kod za turu drugog društva: ista poruka, bez podataka o osobi
        regB = TourRegistration.objects.create(tour=self.tB, user=self.guideA2)
        r = self.scan(checkin.token(regB))
        self.assertEqual((r.status_code, r.json()['detail']), (400, 'Ovaj QR kod nije za ovu turu.'))
        # lista čekanja i odjava
        TourRegistration.objects.filter(pk=self.reg.pk).update(status=TourRegistration.Status.WAITLIST)
        self.assertIn('listi čekanja', self.scan(self.code).json()['detail'])
        TourRegistration.objects.filter(pk=self.reg.pk).update(status=TourRegistration.Status.CANCELLED)
        self.assertEqual(self.scan(self.code).status_code, 400)
        # prije dana ture
        TourRegistration.objects.filter(pk=self.reg.pk).update(status=TourRegistration.Status.REGISTERED)
        later = timezone.now() + timedelta(days=3)
        Tour.objects.filter(pk=self.tA.pk).update(start_at=later)
        self.assertIn('na dan ture', self.scan(self.code).json()['detail'])
        self.reg.refresh_from_db()
        self.assertEqual(self.reg.attendance, '')

    def test_only_guide_of_this_tour(self):
        self.assertEqual(self.scan(self.code, user=self.guideA2).status_code, 404)    # vodič društva, ne ove ture
        self.assertEqual(self.scan(self.code, user=self.adminA).status_code, 403)
        self.assertEqual(self.scan(self.code, user=self.hiker).status_code, 403)
        self.c.logout()
        r = self.c.post(reverse('api_guide:checkin', args=[self.tA.pk]), json.dumps({'code': self.code}),
                        content_type='application/json')
        self.assertEqual(r.status_code, 403)
        self.reg.refresh_from_db()
        self.assertEqual(self.reg.attendance, '')
