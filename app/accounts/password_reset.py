"""Obnavljanje lozinke emailom (handoff 5, samo produkcija).

Tok: korisnik upiše email -> ako aktivan nalog postoji, dobija 8-cifreni kod emailom (outbox,
kategorija "sigurnost") -> upiše email, kod i novu lozinku. Odgovor na zahtjev je uvijek isti, pa
se ne otkriva da li nalog postoji (politika 4.4). Nema tokena ni "magičnog linka" u URL-u.

Zaštita od pogađanja: kod važi 15 minuta, najviše 5 pokušaja po kodu, najviše 3 koda po satu
po nalogu (uz Nginx ograničenje po IP adresi). U bazi je samo HMAC koda (ključ SECRET_KEY).
Sistemski admin i blokiran nalog ne mogu obnoviti lozinku emailom.
"""
import hashlib
import hmac
import re
import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.forms import SetPasswordForm
from django.db import transaction
from django.utils import timezone

from audit.log import audit
from frostbite.api import form_errors
from notifications import events as notifications

from .models import PasswordResetCode, User

CODE_DIGITS = 8
CODE_TTL = timedelta(minutes=15)
MAX_ATTEMPTS = 5
MAX_PER_HOUR = 3

REQUEST_DONE_MSG = ('Ako aktivan nalog s ovim emailom postoji, poslali smo mu kod za obnavljanje lozinke. '
                    'Kod važi 15 minuta. Provjerite i folder za neželjenu poštu.')
INVALID_CODE_MSG = 'Kod nije ispravan ili je istekao. Provjerite email i kod ili zatražite novi kod.'
DONE_MSG = 'Lozinka je promijenjena. Prijavite se novom lozinkom.'
DISABLED_MSG = 'Obnavljanje lozinke emailom trenutno nije dostupno. Obratite se administratoru društva.'


class ResetError(Exception):
    def __init__(self, message, errors=None):
        super().__init__(message)
        self.errors = errors or {}


MISMATCH_MSG = 'Lozinke se ne podudaraju.'


def _password_errors(form):
    """SetPasswordForm stavlja i greške validatora pod drugo polje; ovdje idu pod polje lozinke,
    a pod potvrdu samo nepodudaranje."""
    out = {}
    for messages in form_errors(form).values():
        for m in messages:
            out.setdefault('passwordConfirm' if m == MISMATCH_MSG else 'password', []).append(m)
    return out


def enabled():
    return settings.NOTIFICATIONS_ENABLED


def _hash(user_id, code):
    return hmac.new(settings.SECRET_KEY.encode(), f'reset:{user_id}:{code}'.encode(), hashlib.sha256).hexdigest()


def _normalize_email(email):
    return (email or '').strip().lower()[:254]


def _normalize_code(code):
    """Dozvoljava razmake i crtice ("1234 5678", "1234-5678"); sve ostalo čini kod neispravnim."""
    digits = re.sub(r'[\s-]', '', code or '')
    return digits if re.fullmatch(rf'\d{{{CODE_DIGITS}}}', digits) else None


def _eligible(email):
    return User.objects.filter(email__iexact=email, is_active=True, is_system_admin=False).first()


def request_reset(request, email):
    """Šalje kod ako nalog postoji i limit nije prekoračen. Pozivalac uvijek prikazuje REQUEST_DONE_MSG."""
    email = _normalize_email(email)
    user = _eligible(email) if email else None
    if user is None:
        audit(request, 'LOZINKA_OBNOVA_ZAHTJEV', 'user', details='nalog ne postoji ili nije dozvoljen')
        return
    now = timezone.now()
    if PasswordResetCode.objects.filter(user=user, created_at__gte=now - timedelta(hours=1)).count() >= MAX_PER_HOUR:
        audit(request, 'LOZINKA_OBNOVA_ZAHTJEV', 'user', user.pk, user=user, details='previše zahtjeva u satu')
        return
    code = f'{secrets.randbelow(10 ** CODE_DIGITS):0{CODE_DIGITS}d}'
    with transaction.atomic():
        # stari kodovi prestaju važiti; zapisi stariji od dana se brišu
        PasswordResetCode.objects.filter(user=user, created_at__lt=now - timedelta(days=1)).delete()
        PasswordResetCode.objects.filter(user=user, used_at__isnull=True, expires_at__gt=now).update(expires_at=now)
        PasswordResetCode.objects.create(user=user, code_hash=_hash(user.pk, code), expires_at=now + CODE_TTL)
        notifications.password_reset_code(user, f'{code[:4]} {code[4:]}', now + CODE_TTL)
    audit(request, 'LOZINKA_OBNOVA_ZAHTJEV', 'user', user.pk, user=user)


def confirm_reset(request, email, code, password1, password2):
    """Postavlja novu lozinku ako je kod ispravan. Sve greške koda daju istu poruku (INVALID_CODE_MSG).
    Ostale sesije korisnika postaju nevažeće (Django mijenja session auth hash s lozinkom)."""
    email, digits = _normalize_email(email), _normalize_code(code)
    user = _eligible(email) if email else None
    if user is None or digits is None:
        raise ResetError(INVALID_CODE_MSG)
    now = timezone.now()
    with transaction.atomic():
        row = (PasswordResetCode.objects.select_for_update()
               .filter(user=user, used_at__isnull=True, expires_at__gt=now).order_by('-created_at').first())
        if row is None or row.attempts >= MAX_ATTEMPTS:
            raise ResetError(INVALID_CODE_MSG)
        if not hmac.compare_digest(row.code_hash, _hash(user.pk, digits)):
            row.attempts += 1
            if row.attempts >= MAX_ATTEMPTS:
                row.expires_at = now
            row.save(update_fields=['attempts', 'expires_at'])
            failed = row.attempts
        else:
            failed = 0
            form = SetPasswordForm(user, data={'new_password1': password1 or '', 'new_password2': password2 or ''})
            form.error_messages = {**form.error_messages, 'password_mismatch': MISMATCH_MSG}
            if not form.is_valid():
                raise ResetError('Provjerite novu lozinku.', _password_errors(form))
            form.save()
            row.used_at = now
            row.save(update_fields=['used_at'])
            # vlasnik emaila je dokazao pristup: zaključavanje zbog pogrešnih prijava se poništava
            User.objects.filter(pk=user.pk).update(failed_login_count=0, locked_until=None)
            notifications.password_changed(user)
    if failed:
        # izvan transakcije: brojač pokušaja se upisuje i kad se vraća greška
        audit(request, 'LOZINKA_OBNOVA_NEUSPJEH', 'user', user.pk, user=user, details=f'pokušaj={failed}')
        raise ResetError(INVALID_CODE_MSG)
    audit(request, 'LOZINKA_OBNOVLJENA', 'user', user.pk, user=user)
