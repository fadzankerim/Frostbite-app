"""Obnavljanje lozinke emailom: bez otkrivanja naloga, kod samo kao HMAC, ograničenja pokušaja i zahtjeva."""
from datetime import timedelta

from django.core import mail
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from audit.models import AuditLog
from notifications.models import Outbox
from notifications.sender import send_due

from . import password_reset as reset
from .models import PasswordResetCode, User

OLD, NEW = 'Stara-Lozinka-Planina-1', 'Nova-Lozinka-Vrh-2067'


@override_settings(NOTIFICATIONS_ENABLED=True, EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend')
class PasswordResetTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user('planinar@test.ba', OLD, first_name='Ana', last_name='Test')
        self.c = Client()

    def ask(self, email='planinar@test.ba'):
        return self.c.post(reverse('api_auth:password_reset'), {'email': email}, content_type='application/json')

    def confirm(self, code, password=NEW, confirm=None, email='planinar@test.ba'):
        return self.c.post(reverse('api_auth:password_reset_confirm'),
                           {'email': email, 'code': code, 'password': password, 'passwordConfirm': confirm or password},
                           content_type='application/json')

    def last_code(self):
        return Outbox.objects.filter(template='lozinka_kod').latest('pk').context['code']

    def test_same_answer_for_unknown_email(self):
        known, unknown = self.ask(), self.ask('nepostoji@test.ba')
        self.assertEqual((known.status_code, unknown.status_code), (200, 200))
        self.assertEqual(known.json(), unknown.json())
        self.assertEqual(Outbox.objects.filter(template='lozinka_kod').count(), 1)
        self.assertEqual(AuditLog.objects.filter(action='LOZINKA_OBNOVA_ZAHTJEV').count(), 2)

    def test_code_is_stored_only_as_hmac(self):
        self.ask('PLANINAR@test.ba ')
        code = self.last_code().replace(' ', '')
        row = PasswordResetCode.objects.get(user=self.user)
        self.assertEqual(len(code), 8)
        self.assertNotIn(code, row.code_hash)
        self.assertEqual(len(row.code_hash), 64)
        self.assertLessEqual(row.expires_at, timezone.now() + timedelta(minutes=15))

    def test_full_flow_changes_password_and_ends_other_sessions(self):
        other = Client()
        other.force_login(self.user)
        self.assertEqual(other.get(reverse('api_auth:me')).json()['authenticated'], True)
        User.objects.filter(pk=self.user.pk).update(failed_login_count=3, locked_until=timezone.now() + timedelta(minutes=10))

        self.ask()
        r = self.confirm(self.last_code().replace(' ', '-'))     # razmak ili crtica u kodu su dozvoljeni
        self.assertEqual(r.status_code, 200, r.content)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password(NEW))
        self.assertEqual((self.user.failed_login_count, self.user.locked_until), (0, None))
        self.assertEqual(other.get(reverse('api_auth:me')).json()['authenticated'], False)
        self.assertTrue(Outbox.objects.filter(template='lozinka_promijenjena', user=self.user).exists())
        self.assertTrue(AuditLog.objects.filter(action='LOZINKA_OBNOVLJENA', entity_id=str(self.user.pk)).exists())
        # kod je jednokratan
        self.assertEqual(self.confirm(self.last_code(), password='Treca-Lozinka-Sutjeska-3').status_code, 400)

    def test_wrong_code_attempts_are_limited(self):
        self.ask()
        code = self.last_code()
        wrong = '00000000' if code.replace(' ', '') != '00000000' else '11111111'
        for _ in range(reset.MAX_ATTEMPTS):
            r = self.confirm(wrong)
            self.assertEqual(r.json()['detail'], reset.INVALID_CODE_MSG)
        self.assertEqual(self.confirm(code).status_code, 400)       # ispravan kod više ne važi
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password(OLD))

    def test_expired_code(self):
        self.ask()
        PasswordResetCode.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
        self.assertEqual(self.confirm(self.last_code()).json()['detail'], reset.INVALID_CODE_MSG)

    def test_new_request_invalidates_old_code_and_hourly_limit(self):
        self.ask()
        first = self.last_code()
        self.ask()
        self.assertEqual(self.confirm(first).status_code, 400)
        self.ask()
        self.ask()                                                  # četvrti u satu: ne šalje se
        self.assertEqual(PasswordResetCode.objects.filter(user=self.user).count(), reset.MAX_PER_HOUR)
        self.assertEqual(self.ask().json()['detail'], reset.REQUEST_DONE_MSG)

    def test_weak_password_does_not_consume_code(self):
        self.ask()
        code = self.last_code()
        r = self.confirm(code, password='kratka')
        self.assertEqual(r.status_code, 400)
        self.assertIn('password', r.json()['errors'])
        r = self.confirm(code, password=NEW, confirm=NEW + 'x')
        self.assertIn('passwordConfirm', r.json()['errors'])
        self.assertEqual(self.confirm(code).status_code, 200)

    def test_garbage_input(self):
        self.ask()
        for code in ['', '1234', 'abcdefgh', '1234567890', None, 12345678]:
            r = self.c.post(reverse('api_auth:password_reset_confirm'),
                            {'email': 'planinar@test.ba', 'code': code, 'password': NEW, 'passwordConfirm': NEW},
                            content_type='application/json')
            self.assertEqual(r.json()['detail'], reset.INVALID_CODE_MSG, code)
        self.assertEqual(self.c.post(reverse('api_auth:password_reset'), {'email': ['x']},
                                     content_type='application/json').status_code, 400)
        self.assertEqual(self.c.post(reverse('api_auth:password_reset'), 'nije-json',
                                     content_type='application/json').status_code, 400)

    def test_system_admin_and_blocked_user_get_no_code(self):
        User.objects.create_system_admin('sys@test.ba', OLD, first_name='S', last_name='A')
        User.objects.filter(pk=self.user.pk).update(is_active=False)
        self.ask('sys@test.ba')
        self.ask()
        self.assertFalse(Outbox.objects.filter(template='lozinka_kod').exists())

    def test_logged_in_user_is_refused(self):
        self.c.force_login(self.user)
        self.assertEqual(self.ask().status_code, 400)

    @override_settings(NOTIFICATIONS_ENABLED=False)
    def test_disabled_without_email(self):
        self.assertEqual(self.ask().status_code, 503)
        self.assertEqual(self.confirm('12345678').status_code, 503)
        self.assertFalse(PasswordResetCode.objects.exists())

    def test_email_contains_code_and_outbox_forgets_it(self):
        self.ask()
        code = self.last_code()
        send_due()
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn(code, mail.outbox[0].body)
        self.assertEqual(mail.outbox[0].subject, 'Kod za obnavljanje lozinke')
        self.assertEqual(Outbox.objects.get(template='lozinka_kod').context, {})

    def test_expired_unsent_code_is_forgotten(self):
        self.ask()
        Outbox.objects.filter(template='lozinka_kod').update(expires_at=timezone.now() - timedelta(minutes=1))
        send_due()
        row = Outbox.objects.get(template='lozinka_kod')
        self.assertEqual((row.status, row.context), (Outbox.Status.SKIPPED, {}))
        self.assertEqual(len(mail.outbox), 0)


class BosnianPasswordMessagesTests(TestCase):
    """Poruke validatora lozinke su na bosanskom (registracija, promjena i obnova lozinke)."""

    def test_registration_errors_are_bosnian(self):
        r = Client().post(reverse('api_auth:register'), {
            'email': 'novi@test.ba', 'firstName': 'Ana', 'lastName': 'Kovacevic', 'phone': '',
            'password': '1234567', 'passwordConfirm': '1234567'}, content_type='application/json')
        self.assertEqual(r.status_code, 400)
        messages = ' '.join(m for v in r.json()['errors'].values() for m in v)
        self.assertIn('Lozinka je prekratka: potrebno je najmanje 10 znakova.', messages)
        self.assertIn('Lozinka ne smije biti samo od brojeva.', messages)
        self.assertNotRegex(messages, r'\b(password|This|must|too)\b')

    def test_similarity_names_the_field(self):
        from django.contrib.auth.password_validation import validate_password
        from django.core.exceptions import ValidationError
        with self.assertRaises(ValidationError) as e:
            validate_password('Kovacevic12', User(email='a@test.ba', first_name='Ana', last_name='Kovacevic'))
        self.assertEqual(e.exception.messages, ['Lozinka je previše slična podatku iz vašeg naloga (prezime).'])
