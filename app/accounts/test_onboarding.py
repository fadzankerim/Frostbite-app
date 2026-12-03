"""Onboarding „Prvi uspon“ (P39): oznaka u /api/auth/me/ i završetak na /api/me/onboarding/."""
from django.test import TestCase

from audit.models import AuditLog

from .models import User
from .test_api import PW, ApiClientMixin


class OnboardingTests(ApiClientMixin, TestCase):
    def setUp(self):
        super().setUp()
        self.user = User.objects.create_user('novi@primjer.ba', PW, first_name='Novi', last_name='Planinar')

    def test_new_user_must_onboard_then_done(self):
        self.login(email='novi@primjer.ba')
        self.assertFalse(self.me()['user']['onboardingDone'])
        r = self.post('api_me:onboarding')
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.json()['user']['onboardingDone'])
        self.assertTrue(self.me()['user']['onboardingDone'])
        self.assertEqual(AuditLog.objects.filter(action='ONBOARDING_ZAVRSEN', user=self.user).count(), 1)
        self.post('api_me:onboarding')                    # ponovni poziv ne mijenja ništa
        self.assertEqual(AuditLog.objects.filter(action='ONBOARDING_ZAVRSEN').count(), 1)

    def test_requires_full_name(self):
        User.objects.filter(pk=self.user.pk).update(last_name='')
        self.login(email='novi@primjer.ba')
        self.assertEqual(self.post('api_me:onboarding').status_code, 400)
        self.assertFalse(self.me()['user']['onboardingDone'])

    def test_anonymous_rejected(self):
        self.assertEqual(self.post('api_me:onboarding').status_code, 403)

    def test_system_admin_counts_as_done(self):
        User.objects.create_system_admin('admin@primjer.ba', PW, first_name='S', last_name='A')
        self.login(email='admin@primjer.ba')
        self.assertTrue(self.me()['user']['onboardingDone'])
