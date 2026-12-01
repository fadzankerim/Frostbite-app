"""Samostalni vodič (P33): zahtjev, odluka sistemskog admina, uloge i vidljivost profila."""
import json

from django.urls import reverse

from audit.models import AuditLog
from notifications.models import InAppNotification
from panel.test_base import Base
from profiles import people

from .models import GuideProfile

VALID = {'licenseNumber': 'PSBiH-123', 'licenseIssuer': 'Planinarski savez BiH', 'experienceYears': 6,
         'regions': 'Bjelašnica, Treskavica', 'aboutGuiding': 'Zimske ture i turno skijanje.',
         'paymentInfo': 'Gotovina na polasku.'}


class OrganizerTests(Base):
    def call(self, method, name, data=None, user=None, args=None):
        self.client.force_login(user or self.hiker)
        url = reverse(name, args=args or [])
        if method == 'get':
            return self.client.get(url)
        return getattr(self.client, method)(url, json.dumps(data or {}), content_type='application/json')

    def request(self, user=None, **over):
        return self.call('post', 'api_organizer:profile', {**VALID, **over}, user)

    def decide(self, gp, action, reason=''):
        return self.call('post', 'api_system:organizer_decide', {'action': action, 'reason': reason}, self.sys, [gp.pk])

    def roles(self, user):
        self.client.force_login(user)
        return self.client.get(reverse('api_auth:me')).json()['user']['roles']

    def test_request_validation_and_single_pending(self):
        self.assertIsNone(self.call('get', 'api_organizer:profile').json()['profile'])
        bad = self.request(licenseNumber='', experienceYears=90)
        self.assertEqual(bad.status_code, 400)
        self.assertEqual(set(bad.json()['errors']), {'licenseNumber', 'experienceYears'})
        r = self.request()
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.json()['profile']['status']['code'], 'ZAHTJEV')
        self.assertEqual(self.request().status_code, 400)                       # već čeka
        self.assertTrue(AuditLog.objects.filter(action='ORGANIZATOR_ZAHTJEV', user=self.hiker).exists())
        self.assertTrue(InAppNotification.objects.filter(user=self.sys).exists())
        self.assertEqual(self.request(user=self.sys).status_code, 403)          # sistemski admin ne može

    def test_decisions_roles_and_reapply(self):
        self.request()
        gp = GuideProfile.objects.get(user=self.hiker)
        self.assertFalse(self.roles(self.hiker)['organizer'])
        self.assertEqual(self.decide(gp, 'reject').status_code, 400)             # razlog obavezan
        self.assertEqual(self.decide(gp, 'reject', 'Licenca nije važeća.').status_code, 200)
        self.assertEqual(self.call('get', 'api_organizer:profile').json()['profile']['reason'], 'Licenca nije važeća.')
        self.assertEqual(self.request(licenseNumber='PSBiH-999').status_code, 201)   # ponovo nakon odbijanja
        gp.refresh_from_db()
        self.assertEqual((gp.status, gp.reason), ('ZAHTJEV', ''))
        self.assertEqual(self.decide(gp, 'approve').status_code, 200)
        roles = self.roles(self.hiker)
        self.assertEqual((roles['organizer'], roles['guide']), (True, True))
        self.assertIn(self.hiker.pk, people.public_guide_ids([self.hiker.pk]))   # profil uvijek javan
        self.assertEqual(self.decide(gp, 'approve').status_code, 400)
        self.assertEqual(self.decide(gp, 'suspend', 'Pritužbe.').status_code, 200)
        self.assertFalse(self.roles(self.hiker)['organizer'])
        self.assertEqual(self.decide(gp, 'nepoznato').status_code, 404)

    def test_edit_only_when_approved_license_locked(self):
        self.request()
        self.assertEqual(self.call('put', 'api_organizer:profile', VALID).status_code, 404)
        gp = GuideProfile.objects.get(user=self.hiker)
        self.decide(gp, 'approve')
        r = self.call('put', 'api_organizer:profile', {**VALID, 'licenseNumber': 'DRUGA', 'paymentInfo': 'Uplata na račun.'})
        self.assertEqual(r.status_code, 200)
        self.assertEqual((r.json()['profile']['licenseNumber'], r.json()['profile']['paymentInfo']), ('PSBiH-123', 'Uplata na račun.'))

    def test_system_list_only_for_system_admin(self):
        self.request()
        self.assertEqual(self.call('get', 'api_system:organizers', user=self.adminA).status_code, 403)
        d = self.call('get', 'api_system:organizers', user=self.sys).json()
        self.assertEqual([(r['user']['email'], r['actions']) for r in d['pending']], [('h@p.ba', ['approve', 'reject'])])
