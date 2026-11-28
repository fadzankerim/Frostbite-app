"""Brisanje vlastitog naloga (anonimizacija) i izvoz vlastitih podataka."""
import json
from datetime import timedelta

from django.test import Client
from django.urls import reverse
from django.utils import timezone

from audit.models import AuditLog
from badges.models import Badge, UserBadge
from clubs.models import ClubMembership
from notifications.models import InAppNotification
from notifications.services import link, notify
from panel.test_base import PW, Base
from tours.models import TourRegistration

from .models import User


class AccountApiBase(Base):
    def setUp(self):
        super().setUp()
        self.c = Client()

    def post(self, user, name, data):
        self.c.force_login(user)
        return self.c.post(reverse(f'api_me:{name}'), json.dumps(data), content_type='application/json')


class DeleteAccountTests(AccountApiBase):
    def test_hiker_is_anonymized_and_side_effects_happen(self):
        # hiker je prijavljen na tA; na listi čekanja je vodič2 (tura je "puna" za ovaj test)
        self.tA.max_participants = 1
        self.tA.save()
        waiting = TourRegistration.objects.create(tour=self.tA, user=self.guideA2, status=TourRegistration.Status.WAITLIST)
        past = self.tour(self.A, days=-10, name='Prošla')
        old = TourRegistration.objects.create(tour=past, user=self.hiker, attendance='PRISUSTVOVAO')
        m = ClubMembership.objects.create(club=self.A, user=self.hiker, status=ClubMembership.Status.APPROVED)
        badge = Badge.objects.first() or Badge.objects.create(code='t', name='T', description='d', role='PLANINAR', tier=1, icon='peak')
        UserBadge.objects.create(user=self.hiker, badge=badge)
        notify([self.hiker], 'nove_ture', 'nova_tura', {'tour': 'X', 'club': 'Y', 'start': 's', 'url': link('/ture/1')})
        other = Client()
        other.force_login(self.hiker)

        r = self.post(self.hiker, 'delete', {'password': PW, 'confirm': True})
        self.assertEqual(r.status_code, 200, r.content)

        u = User.objects.get(pk=self.hiker.pk)
        self.assertEqual((u.first_name, u.last_name, u.phone, u.health_notes, u.emergency_contact_name,
                          u.emergency_contact_phone), ('Obrisan', 'korisnik', '', '', '', ''))
        self.assertTrue(u.email.endswith('@obrisani.invalid'))
        self.assertFalse(u.is_active)
        self.assertFalse(u.has_usable_password())
        self.assertIsNotNone(u.deleted_at)
        self.reg.refresh_from_db()
        waiting.refresh_from_db()
        old.refresh_from_db()
        m.refresh_from_db()
        self.assertEqual(self.reg.status, TourRegistration.Status.CANCELLED)
        self.assertEqual(waiting.status, TourRegistration.Status.REGISTERED)         # mjesto prelazi na listu čekanja
        self.assertEqual(old.status, TourRegistration.Status.REGISTERED)             # istorija ostaje
        self.assertEqual(m.status, ClubMembership.Status.EXPIRED)
        self.assertFalse(UserBadge.objects.filter(user=u).exists())
        self.assertFalse(InAppNotification.objects.filter(user=u).exists())
        self.assertEqual(other.get(reverse('api_auth:me')).json()['authenticated'], False)   # ostale sesije
        self.assertEqual(self.c.get(reverse('api_auth:me')).json()['authenticated'], False)   # i trenutna
        self.assertTrue(AuditLog.objects.filter(action='NALOG_OBRISAN', entity_id=str(u.pk)).exists())
        # email je slobodan za novu registraciju, stara lozinka ne radi
        self.assertFalse(Client().login(username='h@p.ba', password=PW))
        self.assertFalse(User.objects.filter(email='h@p.ba').exists())

    def test_blocked_roles(self):
        cases = [(self.sys, 'sistemskog admina'), (self.adminA, 'admin društva „PD A“'), (self.guideA, 'vodič ture')]
        for user, text in cases:
            r = self.post(user, 'delete', {'password': PW, 'confirm': True})
            self.assertEqual(r.status_code, 409, user.email)
            self.assertIn(text, r.json()['detail'])
            user.refresh_from_db()
            self.assertIsNone(user.deleted_at)
            self.c.force_login(user)
            self.assertTrue(self.c.get(reverse('api_me:delete')).json()['blockers'])

    def test_requires_password_and_confirmation(self):
        self.assertIn('confirm', self.post(self.hiker, 'delete', {'password': PW}).json()['errors'])
        r = self.post(self.hiker, 'delete', {'password': 'pogresna', 'confirm': True})
        self.assertEqual(r.json()['errors'], {'password': ['Lozinka nije ispravna.']})
        for bad in [{'password': ['x'], 'confirm': True}, {'confirm': 'true', 'password': PW}, []]:
            self.assertEqual(self.post(self.hiker, 'delete', bad).status_code, 400, bad)
        self.hiker.refresh_from_db()
        self.assertIsNone(self.hiker.deleted_at)
        self.assertEqual(Client().post(reverse('api_me:delete'), {}).status_code, 403)

    def test_system_admin_cannot_reactivate_deleted(self):
        self.post(self.hiker, 'delete', {'password': PW, 'confirm': True})
        self.c.force_login(self.sys)
        r = self.c.post(reverse('api_system:user_toggle', args=[self.hiker.pk]))
        self.assertEqual(r.status_code, 400)
        self.hiker.refresh_from_db()
        self.assertFalse(self.hiker.is_active)


class ExportTests(AccountApiBase):
    def test_export_contains_own_data_only(self):
        r = self.post(self.hiker, 'export', {'password': PW})
        self.assertEqual(r.status_code, 200)
        d = r.json()
        self.assertEqual(d['nalog']['zdravstveneNapomene'], 'TAJNA-DIJAGNOZA')
        self.assertEqual(d['nalog']['email'], 'h@p.ba')
        self.assertEqual([x['tura'] for x in d['prijaveNaTure']], [self.tA.name])
        text = json.dumps(d)
        for foreign in ['a@a.ba', 'g@a.ba', 'b@b.ba']:
            self.assertNotIn(foreign, text)
        self.assertTrue(AuditLog.objects.filter(action='IZVOZ_PODATAKA', user=self.hiker).exists())

    def test_export_requires_password(self):
        r = self.post(self.hiker, 'export', {'password': 'pogresna'})
        self.assertEqual(r.status_code, 400)
        self.assertNotIn('TAJNA', r.content.decode())
        self.assertEqual(Client().post(reverse('api_me:export'), {}).status_code, 403)
        self.assertTrue(AuditLog.objects.filter(action='IZVOZ_PODATAKA_ODBIJEN', user=self.hiker).exists())
