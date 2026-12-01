"""Dijeljenje prevoza (P29): vidljivost kao „Ko ide“, javljanje i odluka, poruke, brisanje."""
import json
from datetime import timedelta

from django.urls import reverse
from django.utils import timezone

from accounts.models import User
from notifications.models import InAppNotification, Outbox
from panel.test_base import PW, Base
from tours.models import Tour, TourRegistration

from . import services
from .models import Ride, RideJoin, RideMessage


class RideBase(Base):
    def setUp(self):
        super().setUp()
        self.h2 = User.objects.create_user('h2@p.ba', PW, first_name='Lana', last_name='Kovač')
        self.h3 = User.objects.create_user('h3@p.ba', PW, first_name='Edin', last_name='Hodžić')
        TourRegistration.objects.create(tour=self.tA, user=self.h2)
        TourRegistration.objects.create(tour=self.tA, user=self.h3, status=TourRegistration.Status.WAITLIST)
        self.outsider = User.objects.create_user('x@p.ba', PW, first_name='Neko', last_name='Drugi')

    def url(self, name, *args):
        return reverse(f'api_tours:{name}', args=[self.tA.pk, *args])

    def post(self, name, *args, data=None):
        return self.client.post(self.url(name, *args), json.dumps(data or {}), content_type='application/json')

    def offer(self, user=None, **kw):
        self.as_(user or self.hiker)
        data = {'kind': 'NUDIM', 'seats': 2, 'fromPlace': 'Sarajevo, Ilidža', 'note': 'Polazim s pumpe'}
        data.update(kw)
        return self.post('rides', data=data)

    def listing(self, user):
        self.as_(user)
        return self.client.get(self.url('rides')).json()


class VisibilityTests(RideBase):
    def test_only_participants_and_guide(self):
        self.assertEqual(self.offer().status_code, 201)
        for u in (self.h2, self.h3, self.guideA):
            d = self.listing(u)
            self.assertEqual([r['owner'] for r in d['rides']], ['Planinar T.'])
        self.as_(self.outsider)
        self.assertEqual(self.client.get(self.url('rides')).status_code, 404)
        self.as_(self.guideA2)                                   # vodič društva, ali ne ove ture
        self.assertEqual(self.client.get(self.url('rides')).status_code, 404)
        self.as_(self.sys)
        self.assertEqual(self.client.get(self.url('rides')).status_code, 403)
        self.client.logout()
        self.assertIn(self.client.get(self.url('rides')).status_code, (401, 403))

    def test_no_contact_data_in_payload(self):
        self.offer()
        body = json.dumps(self.listing(self.h2))
        for secret in ['h@p.ba', '061 999 888', 'TAJNA-DIJAGNOZA', 'Mama', 'Test"']:
            self.assertNotIn(secret, body)

    def test_owner_who_left_is_hidden_and_purged(self):
        self.offer()
        TourRegistration.objects.filter(pk=self.reg.pk).update(status=TourRegistration.Status.CANCELLED)
        self.assertEqual(self.listing(self.h2)['rides'], [])
        services.purge()
        self.assertFalse(Ride.objects.exists())


class CreateTests(RideBase):
    def test_validation(self):
        for bad in [{'seats': 0}, {'seats': 9}, {'seats': True}, {'seats': '2'}, {'kind': 'X'},
                    {'fromPlace': '  '}, {'fromPlace': 'x' * 81}, {'note': 'x' * 301}, {'departAt': 'sutra'},
                    {'departAt': (timezone.localtime(self.tA.start_at) + timedelta(hours=1)).strftime('%Y-%m-%dT%H:%M')},
                    {'departAt': (timezone.localtime(self.tA.start_at) - timedelta(hours=30)).strftime('%Y-%m-%dT%H:%M')}]:
            self.assertEqual(self.offer(**bad).status_code, 400, bad)
        self.assertFalse(Ride.objects.exists())

    def test_one_ride_per_tour_and_clean_text(self):
        ok = (timezone.localtime(self.tA.start_at) - timedelta(hours=2)).strftime('%Y-%m-%dT%H:%M')
        self.assertEqual(self.offer(fromPlace='Sarajevo\u0007  centar‮', departAt=ok).status_code, 201)
        self.assertEqual(Ride.objects.get().from_place, 'Sarajevo centar')
        self.assertFalse(self.listing(self.hiker)['canPost'])
        self.assertEqual(self.offer(kind='TREBAM').status_code, 400)


class FlowTests(RideBase):
    def setUp(self):
        super().setUp()
        self.offer(seats=1)
        self.ride = Ride.objects.get()

    def test_join_accept_seat_limit_and_messages(self):
        self.as_(self.h2)
        self.assertEqual(self.post('ride_join', self.ride.pk).status_code, 200)
        self.assertEqual(self.post('ride_join', self.ride.pk).status_code, 400)            # dvaput
        self.assertTrue(InAppNotification.objects.filter(user=self.hiker, template='prevoz_zahtjev').exists())
        self.as_(self.h3)
        self.assertEqual(self.post('ride_join', self.ride.pk).status_code, 200)

        owner = self.listing(self.hiker)['rides'][0]
        self.assertEqual([j['name'] for j in owner['joins']], ['Lana K.', 'Edin H.'])
        j2, j3 = RideJoin.objects.order_by('created_at')
        self.as_(self.hiker)
        self.assertEqual(self.post('ride_decide', self.ride.pk, j2.pk, data={'accept': True}).status_code, 200)
        self.assertEqual(self.post('ride_decide', self.ride.pk, j3.pk, data={'accept': True}).status_code, 400)   # puno
        self.assertEqual(self.post('ride_decide', self.ride.pk, j3.pk, data={'accept': 'da'}).status_code, 400)
        self.assertTrue(InAppNotification.objects.filter(user=self.h2, template='prevoz_odluka').exists())
        self.as_(self.outsider)
        self.assertEqual(self.post('ride_join', self.ride.pk).status_code, 404)

        # poruke: vlasnik i prihvaćeni da, ostali ne (ni ne vide ih)
        self.as_(self.h2)
        self.assertEqual(self.post('ride_messages', self.ride.pk, data={'text': 'Čekam kod pumpe u 6:30 TAJNA-PORUKA'}).status_code, 201)
        self.as_(self.h3)
        self.assertEqual(self.post('ride_messages', self.ride.pk, data={'text': 'I ja?'}).status_code, 404)
        self.assertNotIn('messages', self.listing(self.h3)['rides'][0])
        owner = self.listing(self.hiker)['rides'][0]
        self.assertEqual(owner['messages'][0]['author'], 'Lana K.')
        self.assertEqual(owner['people'], ['Planinar T.', 'Lana K.'])
        # tekst poruke nikad u emailu ni zvonu
        self.assertTrue(InAppNotification.objects.filter(user=self.hiker, template='prevoz_poruka').exists())
        for o in Outbox.objects.all():
            self.assertNotIn('TAJNA-PORUKA', json.dumps(o.context))
        for n in InAppNotification.objects.all():
            self.assertNotIn('TAJNA-PORUKA', n.title + n.body)

    def test_withdraw_remove_and_own_ride(self):
        self.as_(self.hiker)
        self.assertEqual(self.post('ride_join', self.ride.pk).status_code, 400)            # vlastiti oglas
        self.as_(self.h2)
        self.post('ride_join', self.ride.pk)
        self.assertEqual(self.client.delete(self.url('ride_join', self.ride.pk)).status_code, 200)
        self.assertFalse(RideJoin.objects.exists())
        self.assertEqual(self.client.delete(self.url('ride', self.ride.pk)).status_code, 404)   # tuđi oglas
        self.as_(self.hiker)
        self.assertEqual(self.client.delete(self.url('ride', self.ride.pk)).status_code, 200)
        self.assertFalse(Ride.objects.exists())

    def test_message_validation(self):
        self.as_(self.hiker)
        for bad in ['', '   ', 'x' * 501, ['a'], None]:
            self.assertEqual(self.post('ride_messages', self.ride.pk, data={'text': bad}).status_code, 400, bad)


class PurgeTests(RideBase):
    def test_cancelled_and_past_tours(self):
        self.offer()
        self.offer(user=self.h2)
        Tour.objects.filter(pk=self.tA.pk).update(status=Tour.Status.CANCELLED)
        self.assertEqual(services.purge(), 2)
        Tour.objects.filter(pk=self.tA.pk).update(status=Tour.Status.PUBLISHED)
        self.offer()
        start = timezone.now() - timedelta(days=3)
        Tour.objects.filter(pk=self.tA.pk).update(start_at=start, registration_deadline=start - timedelta(days=1))
        self.assertEqual(services.purge(), 1)

    def test_export_and_deletion(self):
        self.offer()
        self.as_(self.h2)
        ride = Ride.objects.get()
        self.post('ride_join', ride.pk)
        RideJoin.objects.update(status=RideJoin.Status.ACCEPTED)
        self.post('ride_messages', ride.pk, data={'text': 'Vidimo se'})
        data = self.client.post(reverse('api_me:export'), json.dumps({'password': PW}), content_type='application/json').json()
        self.assertEqual(data['prevoz']['javljanja'][0]['status'], 'Prihvaćeno')
        self.assertEqual(data['prevoz']['poruke'][0]['tekst'], 'Vidimo se')
        r = self.client.post(reverse('api_me:delete'), json.dumps({'password': PW, 'confirm': True}), content_type='application/json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertFalse(RideJoin.objects.exists())
        self.assertFalse(RideMessage.objects.exists())
        self.assertTrue(Ride.objects.exists())                   # tuđi oglas ostaje
