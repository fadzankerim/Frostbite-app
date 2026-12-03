"""Testovi prijave Googleom (accounts/google.py). Google se ne poziva: token endpoint je zamijenjen
lažnim odgovorom (mock urlopen), a id_token se pravi u testu."""
import base64
import io
import json
import time
from unittest import mock
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit

from django.core import mail
from django.conf import settings
from django.test import TestCase, override_settings
from django.urls import reverse

from audit.models import AuditLog
from notifications.models import Outbox

from . import google
from .models import SocialIdentity, User
from .test_api import PW, ApiClientMixin

CLIENT_ID = 'frostbite-test.apps.googleusercontent.com'
GOOGLE = dict(GOOGLE_CLIENT_ID=CLIENT_ID, GOOGLE_CLIENT_SECRET='tajna',
              GOOGLE_REDIRECT_URI='http://localhost:5173/api/auth/google/callback/')


def b64(obj):
    return base64.urlsafe_b64encode(json.dumps(obj).encode()).rstrip(b'=').decode()


def id_token(**claims):
    return f"{b64({'alg': 'RS256'})}.{b64(claims)}.potpis"


def token_response(body):
    r = mock.MagicMock()
    r.__enter__.return_value = io.BytesIO(json.dumps(body).encode())
    return r


@override_settings(**GOOGLE)
class GoogleFlowTests(ApiClientMixin, TestCase):
    def setUp(self):
        super().setUp()
        self.user = User.objects.create_user('planinar@primjer.ba', PW, first_name='Ana', last_name='Anić')

    # --- pomoćne ---------------------------------------------------------------------
    def start(self, next_path='', **extra):
        r = self.c.get(reverse('api_auth:google_start'), {**({'next': next_path} if next_path else {}), **extra})
        self.assertEqual(r.status_code, 302)
        return r

    def flow(self):
        return self.c.session[google.SESSION_KEY]

    def claims(self, **over):
        f = self.flow()
        now = int(time.time())
        base = {'iss': 'https://accounts.google.com', 'aud': CLIENT_ID, 'azp': CLIENT_ID, 'sub': '1001',
                'email': 'nova@gmail.com', 'email_verified': True, 'given_name': 'Nina', 'family_name': 'Nović',
                'iat': now, 'exp': now + 3600, 'nonce': f['nonce']}
        base.update(over)
        return {k: v for k, v in base.items() if v is not None}

    def callback(self, claims=None, state=None, params=None, response=None):
        state = state if state is not None else self.flow()['state']
        body = response if response is not None else {'id_token': id_token(**(claims or self.claims()))}
        with mock.patch('accounts.google.urlopen', return_value=token_response(body)) as m:
            r = self.c.get(reverse('api_auth:google_callback'), params or {'code': 'kod-1', 'state': state})
        return r, m

    def assertRedirect(self, r, path, **query):
        self.assertEqual(r.status_code, 302)
        u = urlsplit(r['Location'])
        self.assertEqual(u.path, path)
        self.assertEqual({k: v[0] for k, v in parse_qs(u.query).items()}, query)

    # --- početak toka --------------------------------------------------------------
    def test_start_redirects_to_google_with_pkce_and_state(self):
        r = self.start('/ture/5')
        u = urlsplit(r['Location'])
        self.assertEqual(f'{u.scheme}://{u.netloc}{u.path}', google.AUTH_URL)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        f = self.flow()
        self.assertEqual(q['client_id'], CLIENT_ID)
        self.assertEqual(q['redirect_uri'], GOOGLE['GOOGLE_REDIRECT_URI'])
        self.assertEqual(q['state'], f['state'])
        self.assertEqual(q['nonce'], f['nonce'])
        self.assertEqual(q['code_challenge_method'], 'S256')
        self.assertNotIn(f['verifier'], r['Location'])
        self.assertEqual(f['next'], '/ture/5')
        self.assertIn('no-store', r['Cache-Control'])

    def test_start_rejects_external_next(self):
        for bad in ('//zlo.example', 'https://zlo.example', '/\\zlo.example', '/api/me/export/', 'javascript:x'):
            self.start(bad)
            self.assertEqual(self.flow()['next'], '', bad)

    @override_settings(GOOGLE_CLIENT_ID='', GOOGLE_CLIENT_SECRET='')
    def test_disabled(self):
        r = self.c.get(reverse('api_auth:google_start'))
        self.assertRedirect(r, '/prijava', greska='nedostupno')
        self.assertFalse(self.me()['googleLogin'])

    def test_me_reports_google_enabled(self):
        self.assertTrue(self.me()['googleLogin'])

    def test_remember_me_survives_google_round_trip(self):
        self.start('/ture/5', zapamti='1')
        self.assertTrue(self.flow()['remember'])
        r, _ = self.callback()
        self.assertEqual(r.status_code, 302)
        self.assertEqual(self.me()['sessionSeconds'], settings.REMEMBER_ME_AGE)

    def test_google_default_session(self):
        self.start('/ture/5')
        self.callback()
        self.assertEqual(self.me()['sessionSeconds'], settings.SESSION_COOKIE_AGE)

    # --- registracija i prijava -----------------------------------------------------
    def test_new_user_is_registered_and_logged_in(self):
        self.start('/ture/5')
        r, m = self.callback()
        self.assertRedirect(r, '/ture/5')
        self.assertEqual(parse_qs(m.call_args.args[0].data.decode())['grant_type'][0], 'authorization_code')
        user = User.objects.get(email='nova@gmail.com')
        self.assertEqual((user.first_name, user.last_name), ('Nina', 'Nović'))
        self.assertFalse(user.has_usable_password())
        self.assertTrue(SocialIdentity.objects.filter(user=user, subject='1001').exists())
        me = self.me()
        self.assertTrue(me['authenticated'])
        self.assertEqual(me['user']['googleEmail'], 'nova@gmail.com')
        self.assertFalse(me['user']['hasPassword'])
        self.assertNotIn(google.SESSION_KEY, self.c.session)
        self.assertTrue(AuditLog.objects.filter(action='GOOGLE_REGISTRACIJA', user=user).exists())

    def test_verifier_sent_to_token_endpoint(self):
        self.start()
        verifier = self.flow()['verifier']
        _, m = self.callback()
        sent = parse_qs(m.call_args.args[0].data.decode())
        self.assertEqual(sent['code_verifier'][0], verifier)
        self.assertEqual(sent['client_secret'][0], 'tajna')
        self.assertEqual(m.call_args.args[0].full_url, google.TOKEN_URL)

    def test_missing_family_name_still_creates_user(self):
        self.start()
        r, _ = self.callback(self.claims(family_name=None, given_name=None))
        self.assertRedirect(r, '/')
        user = User.objects.get(email='nova@gmail.com')
        self.assertEqual((user.first_name, user.last_name), ('nova', ''))

    def test_linked_user_logs_in_and_session_rotates(self):
        SocialIdentity.objects.create(user=self.user, provider='google', subject='1001', email_at_link='x@gmail.com')
        self.start()
        before = self.c.session.session_key
        r, _ = self.callback(self.claims(email='promijenjen@gmail.com'))   # email na Googleu se promijenio
        self.assertRedirect(r, '/')
        self.assertNotEqual(self.c.session.session_key, before)
        self.assertEqual(self.me()['user']['id'], self.user.pk)
        self.assertTrue(AuditLog.objects.filter(action='GOOGLE_PRIJAVA', user=self.user).exists())

    def test_existing_email_is_not_linked_automatically(self):
        self.start()
        r, _ = self.callback(self.claims(email='PLANINAR@primjer.ba'))
        self.assertRedirect(r, '/prijava', greska='postoji')
        self.assertFalse(self.me()['authenticated'])
        self.assertFalse(SocialIdentity.objects.exists())

    def test_blocked_and_system_admin_rejected(self):
        SocialIdentity.objects.create(user=self.user, provider='google', subject='1001')
        for change in ({'is_active': False}, {'is_active': True, 'is_system_admin': True}):
            User.objects.filter(pk=self.user.pk).update(**change)
            self.start()
            r, _ = self.callback()
            self.assertRedirect(r, '/prijava', greska='nedozvoljeno')
            self.assertFalse(self.me()['authenticated'])

    # --- provjere odgovora i tokena -----------------------------------------------------
    def test_wrong_state_rejected_and_flow_consumed(self):
        self.start()
        r, m = self.callback(state='pogresno')
        self.assertRedirect(r, '/prijava', greska='neuspjelo')
        m.assert_not_called()
        self.assertNotIn(google.SESSION_KEY, self.c.session)

    def test_callback_without_flow_rejected(self):
        r, m = self.callback(state='x', response={'id_token': 'x'})
        self.assertRedirect(r, '/prijava', greska='neuspjelo')
        m.assert_not_called()

    def test_replayed_callback_rejected(self):
        self.start()
        state = self.flow()['state']
        claims = self.claims()
        self.callback(claims, state=state)
        self.token = self.csrf().json()['csrfToken']
        self.assertEqual(self.post('api_auth:logout').status_code, 204)
        self.token = None
        r, _ = self.callback(claims, state=state)
        self.assertRedirect(r, '/prijava', greska='neuspjelo')

    def test_expired_flow_rejected(self):
        self.start()
        s = self.c.session
        s[google.SESSION_KEY] = {**s[google.SESSION_KEY], 'started': int(time.time()) - google.FLOW_TTL - 1}
        s.save()
        r, _ = self.callback(state=s[google.SESSION_KEY]['state'])
        self.assertRedirect(r, '/prijava', greska='neuspjelo')

    def test_user_cancelled(self):
        self.start()
        r, m = self.callback(params={'error': 'access_denied', 'state': self.flow()['state']})
        self.assertRedirect(r, '/prijava', greska='otkazano')
        m.assert_not_called()

    def test_bad_claims_rejected(self):
        cases = [
            ({'iss': 'https://zlo.example'}, 'neuspjelo'),
            ({'aud': 'drugi-klijent'}, 'neuspjelo'),
            ({'azp': 'drugi-klijent'}, 'neuspjelo'),
            ({'nonce': 'pogresan'}, 'neuspjelo'),
            ({'exp': int(time.time()) - 3600}, 'neuspjelo'),
            ({'iat': int(time.time()) - 3600}, 'neuspjelo'),
            ({'sub': None}, 'neuspjelo'),
            ({'email_verified': False}, 'nepotvrden'),
            ({'email_verified': 'true'}, 'nepotvrden'),
        ]
        for over, code in cases:
            self.start()
            r, _ = self.callback(self.claims(**over))
            self.assertRedirect(r, '/prijava', greska=code)
        self.assertFalse(User.objects.filter(email='nova@gmail.com').exists())

    def test_token_endpoint_errors(self):
        for side in (HTTPError(google.TOKEN_URL, 400, 'bad', {}, None), TimeoutError()):
            self.start()
            with mock.patch('accounts.google.urlopen', side_effect=side):
                r = self.c.get(reverse('api_auth:google_callback'), {'code': 'k', 'state': self.flow()['state']})
            self.assertRedirect(r, '/prijava', greska='neuspjelo')
        for body in ({}, {'id_token': 'nije.token'}, {'id_token': 'a.!!!.c'}):
            self.start()
            r, _ = self.callback(response=body)
            self.assertRedirect(r, '/prijava', greska='neuspjelo')

    def test_authenticated_start_goes_to_next(self):
        self.login(email='planinar@primjer.ba')
        r = self.c.get(reverse('api_auth:google_start'), {'next': '/profil'})
        self.assertRedirect(r, '/profil')

    # --- povezivanje i odvezivanje ------------------------------------------------------
    def link_start(self, pw=PW):
        return self.post('api_me:google_link', {'password': pw})

    def test_link_requires_password(self):
        self.login(email='planinar@primjer.ba')
        r = self.link_start('pogresna')
        self.assertEqual(r.status_code, 400)
        self.assertNotIn(google.SESSION_KEY, self.c.session)

    def test_link_flow(self):
        self.login(email='planinar@primjer.ba')
        r = self.link_start()
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.json()['url'].startswith(google.AUTH_URL))
        self.assertEqual(self.flow()['intent'], google.LINK)
        r, _ = self.callback(self.claims(email='ana.gmail@gmail.com', sub='2002'))
        self.assertRedirect(r, '/postavke/sigurnost', google='povezan')
        self.assertEqual(self.me()['user']['googleEmail'], 'ana.gmail@gmail.com')
        self.assertTrue(Outbox.objects.filter(user=self.user, template='google_povezan').exists())
        # nakon odjave se ista osoba prijavljuje Googleom
        self.post('api_auth:logout')
        self.token = None
        self.start()
        r, _ = self.callback(self.claims(email='ana.gmail@gmail.com', sub='2002'))
        self.assertRedirect(r, '/')
        self.assertEqual(self.me()['user']['id'], self.user.pk)

    def test_link_rejects_google_of_other_user(self):
        other = User.objects.create_user('drugi@primjer.ba', PW, first_name='D', last_name='D')
        SocialIdentity.objects.create(user=other, provider='google', subject='2002')
        self.login(email='planinar@primjer.ba')
        self.link_start()
        r, _ = self.callback(self.claims(sub='2002'))
        self.assertRedirect(r, '/postavke/sigurnost', greska='zauzet')
        self.assertFalse(SocialIdentity.objects.filter(user=self.user).exists())

    def test_link_flow_cannot_be_finished_by_other_session_user(self):
        self.login(email='planinar@primjer.ba')
        self.link_start()
        s = self.c.session
        s[google.SESSION_KEY] = {**s[google.SESSION_KEY], 'user_id': self.user.pk + 999}
        s.save()
        r, _ = self.callback(self.claims(sub='2002'))
        self.assertRedirect(r, '/postavke/sigurnost', greska='neuspjelo')
        self.assertFalse(SocialIdentity.objects.exists())

    def test_link_conflict_when_already_linked(self):
        SocialIdentity.objects.create(user=self.user, provider='google', subject='1001')
        self.login(email='planinar@primjer.ba')
        self.assertEqual(self.link_start().status_code, 409)

    def test_unlink(self):
        SocialIdentity.objects.create(user=self.user, provider='google', subject='1001')
        self.login(email='planinar@primjer.ba')
        self.assertEqual(self.post('api_me:google_unlink', {'password': 'pogresna'}).status_code, 400)
        r = self.post('api_me:google_unlink', {'password': PW})
        self.assertEqual(r.status_code, 200)
        self.assertIsNone(r.json()['user']['googleEmail'])
        self.assertFalse(SocialIdentity.objects.exists())
        self.assertTrue(Outbox.objects.filter(user=self.user, template='google_odvezan').exists())

    def test_google_only_user_cannot_unlink(self):
        self.start()
        self.callback()
        self.token = self.csrf().json()['csrfToken']
        r = self.post('api_me:google_unlink', {'password': ''})
        self.assertEqual(r.status_code, 409)
        self.assertTrue(SocialIdentity.objects.exists())

    def test_google_only_user_cannot_log_in_with_password(self):
        self.start()
        self.callback()
        self.post('api_auth:logout')
        self.token = None
        self.assertEqual(self.login(pw='', email='nova@gmail.com').status_code, 400)

    def test_deletion_removes_identity(self):
        from .deletion import delete_account
        SocialIdentity.objects.create(user=self.user, provider='google', subject='1001')
        delete_account(None, self.user)
        self.assertFalse(SocialIdentity.objects.exists())
        self.assertEqual(len(mail.outbox), 0)

    # --- postavljanje lozinke za nalog bez lozinke ----------------------------------------
    def test_google_only_user_sets_password_with_email_code(self):
        self.start()
        self.callback()
        self.token = self.csrf().json()['csrfToken']
        with mock.patch('accounts.password_reset.secrets.randbelow', return_value=12345678):
            r = self.post('api_me:password_set', {})
        self.assertEqual(r.status_code, 200)
        r = self.post('api_me:password_set', {'code': '0000 0000', 'password': 'Nova-Lozinka-Vrh-77',
                                              'passwordConfirm': 'Nova-Lozinka-Vrh-77'})
        self.assertEqual(r.status_code, 400)
        r = self.post('api_me:password_set', {'code': '1234 5678', 'password': 'Nova-Lozinka-Vrh-77',
                                              'passwordConfirm': 'Nova-Lozinka-Vrh-77'})
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.json()['user']['hasPassword'])
        self.assertTrue(self.me()['authenticated'])          # trenutna sesija ostaje
        self.assertTrue(User.objects.get(email='nova@gmail.com').check_password('Nova-Lozinka-Vrh-77'))

    def test_password_set_refused_when_password_exists(self):
        self.login(email='planinar@primjer.ba')
        self.assertEqual(self.post('api_me:password_set', {}).status_code, 409)
