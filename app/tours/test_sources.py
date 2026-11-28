"""Izvor prijave (?izvor=): samo poznate vrijednosti, zbirni brojevi samo za vlastito društvo."""
import json
from datetime import timedelta

from django.urls import reverse
from django.utils import timezone

from panel.test_base import Base

from .models import TourRegistration
from .sources import clean_source


class SourceTests(Base):
    def register(self, user, tour, data):
        self.as_(user)
        self.client.get(reverse('api_auth:csrf'))
        return self.client.post(reverse('api_tours:register', args=[tour.pk]), json.dumps(data),
                                content_type='application/json')

    def counts(self, rows):
        return {r['code']: r['count'] for r in rows}

    def test_clean_source(self):
        self.assertEqual(clean_source('viber'), 'viber')
        for bad in ['Facebook', 'evil', '', None, 5, ['facebook'], 'facebook ']:
            self.assertEqual(clean_source(bad), '', bad)

    def test_registration_stores_only_known_source(self):
        t = self.tour(self.A, name='Nova')
        self.assertEqual(self.register(self.guideA2, t, {'source': 'whatsapp'}).status_code, 201)
        self.assertEqual(TourRegistration.objects.get(tour=t, user=self.guideA2).source, 'whatsapp')
        t2 = self.tour(self.A, name='Druga')
        self.assertEqual(self.register(self.guideA2, t2, {'source': '<script>'}).status_code, 201)
        self.assertEqual(TourRegistration.objects.get(tour=t2, user=self.guideA2).source, '')
        t3 = self.tour(self.A, name='Treća')
        self.assertEqual(self.register(self.guideA2, t3, {}).status_code, 201)       # bez izvora: direktno

    def test_dashboard_counts_only_own_club_recent_active(self):
        TourRegistration.objects.filter(pk=self.reg.pk).update(source='facebook')
        TourRegistration.objects.create(tour=self.tA, user=self.guideA2, source='facebook', status='ODJAVLJEN')
        old = TourRegistration.objects.create(tour=self.tA, user=self.adminB, source='viber')
        TourRegistration.objects.filter(pk=old.pk).update(created_at=timezone.now() - timedelta(days=91))
        TourRegistration.objects.create(tour=self.tB, user=self.guideA, source='instagram')   # drugo društvo
        self.as_(self.adminA)
        d = self.client.get(reverse('api_manage:dashboard', args=[self.A.pk])).json()
        self.assertEqual(self.counts(d['sources']), {'facebook': 1, 'instagram': 0, 'whatsapp': 0, 'viber': 0,
                                                      'email': 0, 'direktno': 0})
        self.assertEqual([r['code'] for r in d['sources']], ['facebook', 'instagram', 'whatsapp', 'viber', 'email', 'direktno'])

    def test_tour_detail_counts(self):
        TourRegistration.objects.create(tour=self.tA, user=self.guideA2, source='email')
        self.as_(self.adminA)
        d = self.client.get(reverse('api_manage:tour', args=[self.A.pk, self.tA.pk])).json()
        self.assertEqual(self.counts(d['sources'])['email'], 1)
        self.assertEqual(self.counts(d['sources'])['direktno'], 1)
