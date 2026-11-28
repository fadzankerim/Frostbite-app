"""Faza B: šablon objave ture (tačni podaci, granice dužine, bezopasan korisnički tekst) i pristup."""
from datetime import datetime
from decimal import Decimal
from zoneinfo import ZoneInfo

from django.test import SimpleTestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from panel.test_base import Base
from tours.models import Tour

from . import services

SARAJEVO = ZoneInfo('Europe/Sarajevo')


class FormatTests(SimpleTestCase):
    def test_numbers_and_price(self):
        self.assertEqual(services._num(Decimal('9.5')), '9,5')
        self.assertEqual(services._num(Decimal('10.0')), '10')
        self.assertEqual(services._num(1200), '1.200')
        self.assertEqual(services.price_text(Decimal('0')), 'Besplatno')
        self.assertEqual(services.price_text(Decimal('12.50')), '12,50 KM')
        self.assertEqual(services.price_text(Decimal('1500')), '1.500 KM')

    def test_clean_removes_control_and_invisible_characters(self):
        self.assertEqual(services.clean('Tura‮​\x00 na\nVlašić\t '), 'Tura na Vlašić')
        self.assertEqual(services.clean('a\r\n\n\n\nb\x07', single_line=False), 'a\n\nb')

    def test_excerpt_cuts_on_word(self):
        text = 'riječ ' * 100
        out = services.excerpt(text, limit=30)
        self.assertTrue(out.endswith('…'))
        self.assertLessEqual(len(out), 31)
        self.assertNotIn('rije…', out)

    def test_hashtag(self):
        self.assertEqual(services.hashtag('Visočica i Rakitnica!'), '#visočicairakitnica')
        self.assertEqual(services.hashtag(' -- '), '')


@override_settings(FROSTBITE_PUBLIC_URL='https://frostbite.example/')
class ShareKitTests(Base):
    def setUp(self):
        super().setUp()
        start = timezone.make_aware(datetime(2030, 6, 15, 7, 30), SARAJEVO)   # subota
        self.t = self.tour(self.A, name='Vlašić <b>*Paljenik*</b>‮', price=Decimal('15.00'),
                           start_at=start, registration_deadline=start.replace(day=13, hour=20, minute=0),
                           description='Lijepa tura.\x00 ' + 'Opis ' * 200, members_only=True, region='Vlašić',
                           length_km=Decimal('12.5'), elevation_gain_m=1100)

    def kit(self):
        return services.share_kit(self.t)

    def test_facts_and_link_are_exact(self):
        posts = {p['network']: p for p in self.kit()['posts']}
        self.assertEqual(list(posts), ['facebook', 'instagram', 'whatsapp', 'viber', 'email'])
        for key, p in posts.items():
            self.assertIn('subota, 15.06.2030. u 07:30', p['text'], key)
            self.assertIn('15 KM', p['text'], key)
            self.assertIn('12,5 km · uspon 1.100 m', p['text'], key)
            self.assertIn('Prijave do: četvrtak, 13.06.2030. u 20:00', p['text'], key)
            self.assertIn('Samo za članove društva', p['text'], key)
            self.assertLessEqual(len(p['text']), p['limit'], key)
            self.assertEqual(p['link'], f'https://frostbite.example/ture/{self.t.pk}?izvor={key}')
            if key != 'instagram':
                self.assertIn(p['link'], p['text'], key)
        # Instagram: linkovi u opisu nisu klikabilni, pa ga tekst ne sadrži
        self.assertNotIn('https://', posts['instagram']['text'])
        self.assertIn('#vlašić', posts['instagram']['text'])

    def test_user_text_stays_plain_and_visible(self):
        for p in self.kit()['posts']:
            self.assertNotIn('‮', p['text'])
            self.assertNotIn('\x00', p['text'])
            self.assertIn('Vlašić <b>', p['text'])         # "HTML" ostaje običan tekst (frontend ga ne tumači)
        whatsapp = next(p for p in self.kit()['posts'] if p['network'] == 'whatsapp')
        self.assertIn('*Vlašić <b>Paljenik</b>*', whatsapp['text'])   # zvjezdice iz naziva ne kvare podebljanje

    def test_description_excerpt_is_short(self):
        fb = self.kit()['posts'][0]['text']
        self.assertIn('Lijepa tura. Opis', fb)
        self.assertLess(fb.count('Opis'), 60)

    def test_variants_are_stable_per_tour(self):
        self.assertEqual(self.kit()['posts'][0]['text'], self.kit()['posts'][0]['text'])
        other = self.tour(self.A, name=self.t.name, start_at=self.t.start_at,
                          registration_deadline=self.t.registration_deadline)
        self.assertNotEqual(services.share_kit(other)['posts'][0]['text'].split('\n')[0],
                            self.kit()['posts'][0]['text'].split('\n')[0])

    def test_only_published_tour(self):
        for st in [Tour.Status.DRAFT, Tour.Status.CLOSED, Tour.Status.CANCELLED, Tour.Status.DONE]:
            self.t.status = st
            with self.assertRaises(services.NotShareable):
                self.kit()


@override_settings(FROSTBITE_PUBLIC_URL='https://frostbite.example')
class ShareApiTests(Base):
    def url(self, club, tour):
        return reverse('api_manage:tour_share', args=[club.pk, tour.pk])

    def test_admin_gets_kit(self):
        self.as_(self.adminA)
        r = self.client.get(self.url(self.A, self.tA))
        self.assertEqual(r.status_code, 200)
        d = r.json()
        self.assertEqual(d['url'], f'https://frostbite.example/ture/{self.tA.pk}')
        self.assertEqual(d['tour']['name'], self.tA.name)
        self.assertEqual(d['tour']['price'], 'Besplatno')
        self.assertTrue(d['publicNow'])
        self.assertEqual(len(d['posts']), 5)

    def test_tour_far_in_future_is_not_public_yet(self):
        later = self.tour(self.A, days=60)
        self.as_(self.adminA)
        d = self.client.get(self.url(self.A, later)).json()
        self.assertFalse(d['publicNow'])

    def test_isolation_and_roles(self):
        self.as_(self.adminA)
        self.assertEqual(self.client.get(self.url(self.A, self.tB)).status_code, 404)   # tura drugog društva
        self.assertEqual(self.client.get(self.url(self.B, self.tB)).status_code, 404)   # tuđe društvo
        for user in [self.guideA, self.hiker, self.sys]:
            self.as_(user)
            self.assertIn(self.client.get(self.url(self.A, self.tA)).status_code, (403, 404), user.email)
        self.client.logout()
        self.assertEqual(self.client.get(self.url(self.A, self.tA)).status_code, 403)

    def test_draft_gives_400(self):
        draft = self.tour(self.A, status=Tour.Status.DRAFT)
        self.as_(self.adminA)
        r = self.client.get(self.url(self.A, draft))
        self.assertEqual(r.status_code, 400)
        self.assertIn('objavljena', r.json()['detail'])

    def test_read_only(self):
        self.as_(self.adminA)
        self.assertEqual(self.client.post(self.url(self.A, self.tA)).status_code, 405)
