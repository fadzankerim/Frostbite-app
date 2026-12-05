"""Vremenska prognoza: parser MET odgovora, keš na serveru, suhi režim, greške i vidljivost."""
import io
import json
from datetime import timedelta
from email.utils import format_datetime
from unittest import mock
from urllib.error import HTTPError, URLError

from django.test import Client, override_settings
from django.urls import reverse
from django.utils import timezone

from panel.test_base import Base
from tours.models import Tour, TourGuide

from . import client, services
from .models import Forecast
from .symbols import describe

UA = 'frostbite-test/1.0 test@example.invalid'
ROUTE = [[43.70812, 18.25651], [43.72, 18.27]]


def met_payload(start, hours=12, temp=4.0, wind=3.0, symbol='partlycloudy_day', precip=0.0):
    series = []
    for h in range(hours):
        t = (start + timedelta(hours=h)).astimezone(timezone.UTC)
        series.append({'time': t.strftime('%Y-%m-%dT%H:%M:%SZ'), 'data': {
            'instant': {'details': {'air_temperature': temp, 'wind_speed': wind, 'wind_from_direction': 200.0}},
            'next_1_hours': {'summary': {'symbol_code': symbol}, 'details': {'precipitation_amount': precip}},
        }})
    return {'type': 'Feature', 'properties': {'timeseries': series}}


class FakeResponse(io.BytesIO):
    def __init__(self, body, headers=None):
        super().__init__(json.dumps(body).encode() if not isinstance(body, bytes) else body)
        self.headers = headers or {}


def expires_in(minutes):
    return {'Expires': format_datetime(timezone.now() + timedelta(minutes=minutes), usegmt=True),
            'Last-Modified': 'Sun, 29 Nov 2026 10:00:00 GMT'}


class ParseTests(Base):
    def test_parse_validates_and_trims(self):
        start = timezone.now()
        data = met_payload(start, hours=3)
        bad = data['properties']['timeseries']
        bad[1]['data']['instant']['details']['air_temperature'] = 'x'            # nije broj
        bad[2]['data']['next_1_hours']['summary']['symbol_code'] = '<script>'    # nepoznat simbol
        bad.append({'time': 'nije-datum', 'data': {}})
        out = client.parse(data)
        self.assertEqual(len(out), 1)
        self.assertEqual(set(out[0]), {'t', 'temp', 'wind', 'dir', 'precip', 'hours', 'symbol'})
        for broken in [None, {}, {'properties': {'timeseries': 'x'}}, {'properties': {'timeseries': []}}]:
            with self.assertRaises(client.WeatherUnavailable):
                client.parse(broken)

    def test_symbols(self):
        self.assertEqual(describe('clearsky_night')['kind'], 'clear')
        self.assertTrue(describe('clearsky_night')['night'])
        self.assertEqual(describe('heavysnowshowers_day')['label'], 'Jaki snježni pljuskovi')
        self.assertEqual(describe('lightrain')['label'], 'Slaba kiša')
        self.assertEqual(describe('rainandthunder')['kind'], 'thunder')
        self.assertEqual(describe('nepoznato')['kind'], 'cloudy')
        self.assertGreater(describe('heavyrain')['severity'], describe('lightrain')['severity'])


@override_settings(WEATHER_USER_AGENT=UA)
class WeatherServiceTests(Base):
    def setUp(self):
        super().setUp()
        start = timezone.now() + timedelta(days=2)
        Tour.objects.filter(pk=self.tA.pk).update(route=ROUTE, start_at=start, registration_deadline=start - timedelta(days=1))
        self.tA.refresh_from_db()

    def test_fetch_once_then_cache(self):
        payload = met_payload(self.tA.start_at - timedelta(hours=1), hours=6, temp=-12, wind=14, symbol='heavysnow')
        with mock.patch.object(client, '_open', return_value=FakeResponse(payload, expires_in(30))) as op:
            w = services.tour_weather(self.tA)
            services.tour_weather(self.tA)
        self.assertEqual(op.call_count, 1)
        req = op.call_args.args[0]
        self.assertEqual(req.get_header('User-agent'), UA)
        self.assertIn('lat=43.71&lon=18.26', req.full_url)                  # najviše 2 decimale
        self.assertTrue(w['available'])
        self.assertEqual((w['location']['lat'], w['location']['lng']), (43.71, 18.26))
        self.assertEqual(len(w['points']), 3)       # tura traje 2 h, polazak nije na pun sat: 3 satne tačke
        self.assertEqual(w['summary']['label'], 'Jak snijeg')
        self.assertEqual({x['code'] for x in w['summary']['warnings']}, {'wind', 'cold'})
        self.assertEqual(w['source']['name'], 'MET Norway')

    def test_expired_uses_if_modified_since_and_304(self):
        payload = met_payload(self.tA.start_at, hours=4)
        with mock.patch.object(client, '_open', return_value=FakeResponse(payload, expires_in(30))):
            services.tour_weather(self.tA)
        Forecast.objects.update(expires_at=timezone.now() - timedelta(minutes=1))
        not_modified = HTTPError('u', 304, 'Not Modified', expires_in(60), None)
        with mock.patch.object(client, '_open', side_effect=not_modified) as op:
            w = services.tour_weather(self.tA)
        self.assertEqual(op.call_args.args[0].get_header('If-modified-since'), 'Sun, 29 Nov 2026 10:00:00 GMT')
        self.assertTrue(w['available'])
        self.assertGreater(Forecast.objects.get().expires_at, timezone.now() + timedelta(minutes=50))

    def test_error_keeps_stale_and_backs_off(self):
        payload = met_payload(self.tA.start_at, hours=4)
        with mock.patch.object(client, '_open', return_value=FakeResponse(payload, expires_in(30))):
            services.tour_weather(self.tA)
        Forecast.objects.update(expires_at=timezone.now() - timedelta(minutes=1))
        with mock.patch.object(client, '_open', side_effect=URLError('mreža')) as op:
            self.assertTrue(services.tour_weather(self.tA)['available'])    # zadnja uspješna prognoza
            services.tour_weather(self.tA)
        self.assertEqual(op.call_count, 1)                                  # pauza nakon greške

    def test_concurrent_request_does_not_fetch_again(self):
        payload = met_payload(self.tA.start_at, hours=4)
        calls = []

        def fetch_while_other_request_arrives(*args, **kwargs):
            calls.append(1)
            if len(calls) == 1:
                services.tour_weather(self.tA)          # drugi zahtjev dok prvi još čeka MET
            return FakeResponse(payload, expires_in(30))

        with mock.patch.object(client, '_open', side_effect=fetch_while_other_request_arrives):
            self.assertTrue(services.tour_weather(self.tA)['available'])
        self.assertEqual(len(calls), 1)
        self.assertIsNone(Forecast.objects.get().retry_after)          # nakon uspjeha nema zaključavanja

    def test_error_without_cache_and_bad_responses(self):
        for side in [URLError('x'), HTTPError('u', 503, 'x', {}, None), None]:
            Forecast.objects.all().delete()
            kw = {'side_effect': side} if side else {'return_value': FakeResponse(b'nije json', {})}
            with mock.patch.object(client, '_open', **kw):
                w = services.tour_weather(self.tA)
            self.assertEqual((w['available'], w['reason']), (False, 'unavailable'))

    def test_reasons(self):
        with mock.patch.object(client, '_open') as op:
            Tour.objects.filter(pk=self.tA.pk).update(route=[])
            self.tA.refresh_from_db()
            self.assertEqual(services.tour_weather(self.tA)['reason'], 'no_location')
            far = timezone.now() + timedelta(days=20)
            Tour.objects.filter(pk=self.tA.pk).update(route=ROUTE, start_at=far, registration_deadline=far)
            self.tA.refresh_from_db()
            w = services.tour_weather(self.tA)
            self.assertEqual(w['reason'], 'later')
            self.assertEqual(w['availableFrom'], (far - services.HORIZON).isoformat())
            past = timezone.now() - timedelta(days=1)
            Tour.objects.filter(pk=self.tA.pk).update(start_at=past, registration_deadline=past)
            self.tA.refresh_from_db()
            self.assertEqual(services.tour_weather(self.tA)['reason'], 'past')
        op.assert_not_called()

    @override_settings(WEATHER_USER_AGENT='')
    def test_dry_mode_reads_cache_only(self):
        with mock.patch.object(client, '_open') as op:
            self.assertEqual(services.tour_weather(self.tA)['reason'], 'unavailable')
            self.assertFalse(Forecast.objects.exists())
            Forecast.objects.create(lat='43.71', lng='18.26', series=client.parse(met_payload(self.tA.start_at, 3)),
                                    fetched_at=timezone.now(), expires_at=timezone.now() - timedelta(hours=1))
            self.assertTrue(services.tour_weather(self.tA)['available'])
        op.assert_not_called()


@override_settings(WEATHER_USER_AGENT='')
class WeatherApiTests(Base):
    def setUp(self):
        super().setUp()
        start = timezone.now() + timedelta(days=2)
        for t in (self.tA, self.tB):
            Tour.objects.filter(pk=t.pk).update(route=ROUTE, start_at=start, registration_deadline=start - timedelta(days=1))
        Forecast.objects.create(lat='43.71', lng='18.26', series=client.parse(met_payload(start, 3)),
                                fetched_at=timezone.now(), expires_at=timezone.now() + timedelta(hours=1))
        self.c = Client()

    def test_public_tour_only(self):
        r = self.c.get(reverse('api_tours:weather', args=[self.tA.pk]))
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.json()['available'])
        Tour.objects.filter(pk=self.tA.pk).update(status=Tour.Status.CLOSED)
        self.assertEqual(self.c.get(reverse('api_tours:weather', args=[self.tA.pk])).status_code, 404)
        self.assertEqual(self.c.post(reverse('api_tours:weather', args=[self.tB.pk])).status_code, 405)

    def test_guide_and_admin_scopes(self):
        Tour.objects.filter(pk=self.tA.pk).update(status=Tour.Status.CLOSED)     # nije javna, ali vodič i admin vide
        self.c.force_login(self.guideA)
        self.assertTrue(self.c.get(reverse('api_guide:weather', args=[self.tA.pk])).json()['available'])
        self.assertEqual(self.c.get(reverse('api_guide:weather', args=[self.tB.pk])).status_code, 404)
        TourGuide.objects.filter(tour=self.tA).delete()
        self.assertEqual(self.c.get(reverse('api_guide:weather', args=[self.tA.pk])).status_code, 404)
        self.c.force_login(self.adminA)
        self.assertTrue(self.c.get(reverse('api_manage:tour_weather', args=[self.A.pk, self.tA.pk])).json()['available'])
        self.assertEqual(self.c.get(reverse('api_manage:tour_weather', args=[self.A.pk, self.tB.pk])).status_code, 404)
        self.assertEqual(self.c.get(reverse('api_manage:tour_weather', args=[self.B.pk, self.tB.pk])).status_code, 404)
