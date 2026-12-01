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


class OrganizerToursTests(Base):
    """Ture samostalnog vodiča (P34): isti tok kao društvo, opseg je organizator."""

    def setUp(self):
        super().setUp()
        self.org = self.hiker
        GuideProfile.objects.create(user=self.org, status=GuideProfile.Status.APPROVED, license_number='L-1',
                                    license_issuer='PSBiH', experience_years=5, payment_info='Gotovina na polasku.')
        self.client.force_login(self.org)

    def data(self, **over):
        from datetime import timedelta
        from django.utils import timezone
        start = timezone.localtime() + timedelta(days=10)
        d = {'name': 'Solo tura', 'region': 'Prenj', 'description': '', 'startAt': start.strftime('%Y-%m-%dT%H:%M'),
             'registrationDeadline': (start - timedelta(days=1)).strftime('%Y-%m-%dT%H:%M'), 'meetingPoint': 'Konjic',
             'difficulty': 'TESKA', 'lengthKm': 14, 'elevationGainM': 1200, 'durationH': 9, 'maxParticipants': 8,
             'price': 40, 'membersOnly': True, 'requiredEquipment': '', 'route': []}
        d.update(over)
        return d

    def post(self, name, data=None, args=None, user=None):
        if user:
            self.client.force_login(user)
        return self.client.post(reverse(name, args=args or []), json.dumps(data or {}), content_type='application/json')

    def create(self):
        r = self.post('api_organizer:tours', self.data())
        self.assertEqual(r.status_code, 201, r.content)
        from tours.models import Tour
        return Tour.objects.get(name='Solo tura')

    def test_create_publish_public_and_register(self):
        from tours.models import TourGuide, TourRegistration
        t = self.create()
        self.assertEqual((t.club_id, t.organizer_id, t.members_only, t.status), (None, self.org.pk, False, 'NACRT'))
        self.assertTrue(TourGuide.objects.filter(tour=t, user=self.org, status='ODOBREN').exists())
        self.assertEqual(self.post('api_organizer:transition', {'action': 'publish'}, [t.pk]).status_code, 200)

        self.client.logout()
        d = self.client.get(reverse('api_tours:detail', args=[t.pk])).json()
        self.assertEqual((d['club'], d['organizer']['id']), ({'id': None, 'name': 'Planinar T.'}, self.org.pk))
        self.assertIn(t.pk, [x['id'] for x in self.client.get(reverse('api_tours:list')).json()['results']])

        r = self.post('api_tours:register', args=[t.pk], user=self.guideA2)
        self.assertEqual(r.status_code, 201, r.content)
        self.assertTrue(TourRegistration.objects.filter(tour=t, user=self.guideA2).exists())
        # organizator vidi učesnike kroz panel vodiča
        self.client.force_login(self.org)
        self.assertEqual(self.client.get(reverse('api_guide:tour', args=[t.pk])).status_code, 200)
        led = [x['id'] for x in self.client.get(reverse('api_guide:dashboard')).json()['myTours']]
        self.assertIn(t.pk, led)

    def test_scope_and_access(self):
        t = self.create()
        self.assertEqual(self.client.get(reverse('api_organizer:tour', args=[self.tA.pk])).status_code, 404)   # tura društva
        self.assertEqual(self.client.get(reverse('api_organizer:tour', args=[t.pk])).status_code, 200)
        self.client.force_login(self.guideA)                                       # nije organizator
        self.assertEqual(self.client.get(reverse('api_organizer:tours')).status_code, 403)
        self.client.force_login(self.adminA)                                       # društvo ne vidi turu organizatora
        self.assertEqual(self.client.get(reverse('api_manage:tour', args=[self.A.pk, t.pk])).status_code, 404)
        self.client.force_login(self.org)
        self.assertEqual([x['name'] for x in self.client.get(reverse('api_organizer:calendar') + f'?month={t.start_at:%Y-%m}').json()['tours']],
                         ['Solo tura'])

    def test_suspended_hides_tours(self):
        t = self.create()
        self.post('api_organizer:transition', {'action': 'publish'}, [t.pk])
        GuideProfile.objects.filter(user=self.org).update(status=GuideProfile.Status.SUSPENDED)
        self.client.logout()
        self.assertEqual(self.client.get(reverse('api_tours:detail', args=[t.pk])).status_code, 404)
        self.client.force_login(self.org)
        self.assertEqual(self.client.get(reverse('api_organizer:tours')).status_code, 403)

    def test_public_filter_by_host(self):
        t = self.create()
        self.post('api_organizer:transition', {'action': 'publish'}, [t.pk])
        self.client.logout()
        get = lambda host: [x['name'] for x in self.client.get(reverse('api_tours:list') + f'?host={host}').json()['results']]  # noqa: E731
        self.assertEqual(get('samostalni'), ['Solo tura'])
        self.assertNotIn('Solo tura', get('drustva'))
        self.assertEqual(self.client.get(reverse('api_tours:list') + '?host=x').status_code, 400)

    def test_payment_info_only_for_registered(self):
        t = self.create()
        self.post('api_organizer:transition', {'action': 'publish'}, [t.pk])
        self.client.force_login(self.guideA2)
        detail = lambda: self.client.get(reverse('api_tours:detail', args=[t.pk])).json()['paymentInfo']  # noqa: E731
        self.assertIsNone(detail())
        self.post('api_tours:register', args=[t.pk], user=self.guideA2)
        self.assertEqual(detail(), 'Gotovina na polasku.')
        self.assertIsNone(self.client.get(reverse('api_tours:detail', args=[self.tA.pk])).json()['paymentInfo'])


class EarningsTests(OrganizerToursTests):
    """Evidencija uplata i zarada (P35)."""

    def published(self):
        t = self.create()
        self.post('api_organizer:transition', {'action': 'publish'}, [t.pk])
        from tours.models import TourRegistration
        reg = TourRegistration.objects.create(tour=t, user=self.guideA2)
        TourRegistration.objects.create(tour=t, user=self.adminB)
        self.client.force_login(self.org)
        return t, reg

    def pay(self, t, reg, **data):
        return self.post('api_organizer:payment', data, [t.pk, reg.pk])

    def test_mark_and_undo(self):
        t, reg = self.published()
        r = self.pay(t, reg, paid=True)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()['payment']['amount'], 40.0)                   # zadano: cijena ture
        self.assertEqual(self.pay(t, reg, paid=True, amount='35,50', note='Pola unaprijed').json()['payment']['amount'], 35.5)
        self.assertTrue(AuditLog.objects.filter(action='UPLATA_EVIDENTIRANA').exists())
        d = self.client.get(reverse('api_organizer:tour', args=[t.pk])).json()
        self.assertEqual([x['payment'] is not None for x in d['registrations']].count(True), 1)
        for bad in [{'paid': 'da'}, {'paid': True, 'amount': -1}, {'paid': True, 'amount': 'x'}, {'paid': True, 'note': 'x' * 121}]:
            self.assertEqual(self.pay(t, reg, **bad).status_code, 400, bad)
        self.assertIsNone(self.pay(t, reg, paid=False).json()['payment'])
        self.pay(t, reg, paid=True)
        # učesnik vidi status u svojim prijavama
        self.client.force_login(self.guideA2)
        mine = self.client.get(reverse('api_me:registrations')).json()['upcoming']
        row = next(x for x in mine if x['tour']['id'] == t.pk)
        self.assertEqual((row['paid'], row['tour']['solo']), (True, True))

    def test_scope(self):
        t, reg = self.published()
        self.assertEqual(self.pay(self.tA, reg, paid=True).status_code, 404)        # tura društva
        from tours.models import TourRegistration
        self.assertEqual(self.post('api_organizer:payment', {'paid': True}, [t.pk, self.reg.pk]).status_code, 404)
        self.client.force_login(self.adminA)
        self.assertEqual(self.post('api_organizer:payment', {'paid': True}, [t.pk, reg.pk]).status_code, 403)
        TourRegistration.objects.filter(pk=reg.pk).update(status='ODJAVLJEN')
        self.client.force_login(self.org)
        self.assertEqual(self.pay(t, reg, paid=True).status_code, 404)

    def test_summary(self):
        t, reg = self.published()
        self.pay(t, reg, paid=True, amount=40)
        d = self.client.get(reverse('api_organizer:earnings')).json()
        self.assertEqual((d['collected'], d['expected'], d['outstanding'], d['paidCount']), (40.0, 40.0, 0, 1))
        self.assertEqual(d['tours'][0], {**d['tours'][0], 'name': 'Solo tura', 'registered': 2, 'paid': 1, 'collected': 40.0})
        self.assertEqual(len(d['series']), 12)
        self.assertEqual(d['series'][-1]['value'], 40.0)
