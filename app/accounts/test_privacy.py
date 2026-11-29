"""Politika privatnosti i izričita saglasnost za zdravstvene napomene."""
import json

from django.test import Client, override_settings
from django.urls import reverse

from audit.models import AuditLog
from panel.test_base import Base

from .models import User
from .privacy import CONSENT_REQUIRED, POLICY_VERSION


class HealthConsentTests(Base):
    def put(self, user, **data):
        c = Client()
        c.force_login(user)
        base = {'firstName': user.first_name, 'lastName': user.last_name, 'phone': '', 'emergencyContactName': '',
                'emergencyContactPhone': '', 'healthNotes': ''}
        return c.put(reverse('api_me:profile'), json.dumps({**base, **data}), content_type='application/json')

    def test_notes_without_consent_are_refused(self):
        u = self.guideA2
        r = self.put(u, healthNotes='Dijabetes tip 1')
        self.assertEqual(r.status_code, 400)
        self.assertEqual(r.json()['errors'], {'healthConsent': [CONSENT_REQUIRED]})
        u.refresh_from_db()
        self.assertEqual((u.health_notes, u.health_consent_at), ('', None))
        for not_true in ['true', 1, 'da']:
            self.assertEqual(self.put(u, healthNotes='x', healthConsent=not_true).status_code, 400)

    def test_give_and_withdraw_consent(self):
        u = self.guideA2
        r = self.put(u, healthNotes='Dijabetes tip 1', healthConsent=True)
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.json()['healthConsent'])
        u.refresh_from_db()
        self.assertEqual(u.health_notes, 'Dijabetes tip 1')
        given = u.health_consent_at
        self.assertIsNotNone(given)
        self.assertTrue(AuditLog.objects.filter(action='SAGLASNOST_ZDRAVLJE_DATA', entity_id=str(u.pk),
                                                details=f'politika={POLICY_VERSION}').exists())
        # ponovno snimanje ne mijenja vrijeme saglasnosti
        self.put(u, healthNotes='Dijabetes tip 1, nosi inzulin', healthConsent=True)
        u.refresh_from_db()
        self.assertEqual(u.health_consent_at, given)
        # povlačenje briše napomene (i kad ih klijent pošalje)
        r = self.put(u, healthNotes='', healthConsent=False)
        self.assertEqual(r.status_code, 200)
        u.refresh_from_db()
        self.assertEqual((u.health_notes, u.health_consent_at), ('', None))
        self.assertTrue(AuditLog.objects.filter(action='SAGLASNOST_ZDRAVLJE_POVUCENA', entity_id=str(u.pk)).exists())

    def test_guide_sees_notes_only_with_consent(self):
        c = Client()
        c.force_login(self.guideA)
        url = reverse('api_guide:tour', args=[self.tA.pk])
        self.assertIn('TAJNA-DIJAGNOZA', c.get(url).content.decode())
        User.objects.filter(pk=self.hiker.pk).update(health_consent_at=None)      # npr. stari podatak
        self.assertNotIn('TAJNA-DIJAGNOZA', c.get(url).content.decode())


class LegalTests(Base):
    def test_operator_comes_from_environment(self):
        d = Client().get(reverse('api_legal')).json()
        self.assertEqual(d['policyVersion'], POLICY_VERSION)
        self.assertFalse(d['operator']['configured'])
        with override_settings(FROSTBITE_OPERATOR_NAME='Frostbite d.o.o.', FROSTBITE_OPERATOR_EMAIL='privatnost@frostbite.test',
                               FROSTBITE_OPERATOR_ADDRESS='Sarajevo'):
            d = Client().get(reverse('api_legal')).json()
        self.assertEqual(d['operator'], {'configured': True, 'name': 'Frostbite d.o.o.',
                                         'email': 'privatnost@frostbite.test', 'address': 'Sarajevo'})
