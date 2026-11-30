"""Offline paket ture (P28): samo za učesnike i vodiča, bez ličnih podataka."""
import json
from datetime import timedelta

from django.urls import reverse
from django.utils import timezone

from panel.test_base import Base

from .models import Tour, TourGuide, TourRegistration


class OfflinePackageTests(Base):
    def get(self, tour=None):
        return self.client.get(reverse('api_tours:offline', args=[(tour or self.tA).pk]))

    def test_participant_gets_tour_data_only(self):
        Tour.objects.filter(pk=self.tA.pk).update(route=[[43.7, 18.2], [43.71, 18.21]], required_equipment='Dereze')
        self.as_(self.hiker)
        r = self.get()
        self.assertEqual(r.status_code, 200)
        d = r.json()
        self.assertEqual((d['name'], d['meetingPoint'], d['requiredEquipment']), (self.tA.name, 'M', 'Dereze'))
        self.assertEqual(d['start'], [43.7, 18.2])
        self.assertEqual(len(d['route']), 2)
        self.assertIn('weather', d)
        self.assertGreater(d['expiresAt'], d['startAt'])
        body = json.dumps(d)
        for secret in ['TAJNA-DIJAGNOZA', '061 999 888', '062 777 666', 'Mama', 'h@p.ba', 'Planinar', 'token', 'fbp:']:
            self.assertNotIn(secret, body)
        self.assertNotIn(str(self.reg.pk), [str(v) for v in d.values() if isinstance(v, int) and v != self.tA.pk])

    def test_waitlist_and_guide_allowed(self):
        TourRegistration.objects.filter(pk=self.reg.pk).update(status=TourRegistration.Status.WAITLIST)
        self.as_(self.hiker)
        self.assertEqual(self.get().status_code, 200)
        self.as_(self.guideA)
        self.assertEqual(self.get().status_code, 200)
        self.assertEqual(self.get().json()['guides'], ['VodicA Test'])

    def test_others_get_404(self):
        TourRegistration.objects.filter(pk=self.reg.pk).update(status=TourRegistration.Status.CANCELLED)
        self.as_(self.hiker)
        self.assertEqual(self.get().status_code, 404)                     # odjavljen
        self.as_(self.guideA2)
        self.assertEqual(self.get().status_code, 404)                     # vodič društva, ali ne ove ture
        TourGuide.objects.create(tour=self.tA, user=self.guideA2)          # samo prijava za vođenje
        self.assertEqual(self.get().status_code, 404)
        self.as_(self.adminB)
        self.assertEqual(self.get().status_code, 404)
        self.as_(self.sys)
        self.assertEqual(self.get().status_code, 403)
        self.client.logout()
        self.assertIn(self.get().status_code, (401, 403))

    def test_closed_ok_cancelled_and_expired_404(self):
        self.as_(self.hiker)
        Tour.objects.filter(pk=self.tA.pk).update(status=Tour.Status.CLOSED)
        self.assertEqual(self.get().status_code, 200)                     # prijave zatvorene, tura ide
        Tour.objects.filter(pk=self.tA.pk).update(status=Tour.Status.CANCELLED)
        self.assertEqual(self.get().status_code, 404)
        start = timezone.now() - timedelta(days=2)
        Tour.objects.filter(pk=self.tA.pk).update(status=Tour.Status.CLOSED, start_at=start,
                                                  registration_deadline=start - timedelta(days=1))
        self.assertEqual(self.get().status_code, 404)                     # dan nakon završetka
