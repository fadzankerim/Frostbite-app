"""Prijava Googleom (OpenID Connect, "authorization code" tok s PKCE), bez dodatnih paketa.

Tok:
  1. begin(): state, nonce i PKCE verifier idu u sesiju (10 minuta, jednokratno), korisnik se
     preusmjerava na Google.
  2. Google vraća korisnika na GOOGLE_REDIRECT_URI s `code` i `state`.
  3. finish(): state se provjerava, kod se razmjenjuje za id_token DIREKTNO s Googleovim token
     endpointom preko TLS-a (uz client secret i PKCE). Zato se potpis id_tokena ne provjerava
     posebno (OpenID Connect Core 3.1.3.7, tačka 6), ali se provjeravaju iss, aud, azp, exp, iat i nonce.

Pravila:
  - Identitet se veže na Googleov `sub`, ne na email (email na Google nalogu se može promijeniti).
  - Ako nalog s tim emailom već postoji, a nije povezan, prijava se ODBIJA: korisnik se prijavljuje
    lozinkom i povezuje Google u Postavkama (nema automatskog povezivanja po emailu).
  - Povezivanje traži potvrdu lozinkom (ukradena sesija ne smije trajno dodati napadačev Google).
  - Sistemski admin, blokiran i obrisan nalog se ne mogu prijaviti Googleom.
  - Novi nalog dobija neupotrebljivu lozinku; lozinku može postaviti kroz „Zaboravljena lozinka“.
"""
import base64
import hashlib
import hmac
import json
import secrets
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from django.conf import settings
from django.contrib.auth import login
from django.db import IntegrityError, transaction
from django.utils import timezone
from django.utils.http import url_has_allowed_host_and_scheme

from audit.log import audit
from notifications import events as notifications

from .models import SocialIdentity, User

AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
TOKEN_URL = 'https://oauth2.googleapis.com/token'
ISSUERS = ('https://accounts.google.com', 'accounts.google.com')
SESSION_KEY = 'google_oidc'
FLOW_TTL = 10 * 60
MAX_TOKEN_AGE = 10 * 60
CLOCK_SKEW = 120
BACKEND = 'accounts.backends.LockoutEmailBackend'
PROVIDER = SocialIdentity.Provider.GOOGLE

LOGIN, LINK = 'login', 'link'

# Kodovi grešaka idu u URL (/prijava?greska=...); poruke za njih prikazuje frontend.
ERR_UNAVAILABLE = 'nedostupno'
ERR_CANCELLED = 'otkazano'
ERR_FAILED = 'neuspjelo'
ERR_EXISTS = 'postoji'
ERR_NOT_ALLOWED = 'nedozvoljeno'
ERR_UNVERIFIED = 'nepotvrden'
ERR_TAKEN = 'zauzet'           # Google nalog je već povezan s drugim Frostbite nalogom
ERR_ALREADY = 'vec-povezan'    # korisnik već ima povezan Google nalog


class GoogleError(Exception):
    def __init__(self, code, details=''):
        super().__init__(code)
        self.code = code
        self.details = details


def enabled():
    return bool(settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET)


def safe_next(raw):
    """Isto pravilo kao frontend/src/lib/safeNext.ts: samo relativna putanja unutar aplikacije."""
    if not isinstance(raw, str) or not raw or len(raw) > 2000:
        return ''
    if not raw.startswith('/') or raw.startswith('//') or '\\' in raw:
        return ''
    if any(ord(ch) < 32 or ord(ch) == 127 for ch in raw):
        return ''
    if raw.startswith('/api/') or not url_has_allowed_host_and_scheme(raw, allowed_hosts=None):
        return ''
    return raw


def _b64url(data):
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode('ascii')


def begin(request, intent, next_path='', remember=False):
    """Sprema stanje toka u sesiju i vraća adresu Googleove stranice za prijavu."""
    if not enabled():
        raise GoogleError(ERR_UNAVAILABLE)
    state, nonce, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(32), secrets.token_urlsafe(64)
    request.session[SESSION_KEY] = {
        'state': state, 'nonce': nonce, 'verifier': verifier, 'intent': intent,
        'next': safe_next(next_path), 'started': int(time.time()), 'remember': bool(remember),
        'user_id': request.user.pk if intent == LINK else None,
    }
    params = {
        'client_id': settings.GOOGLE_CLIENT_ID,
        'redirect_uri': settings.GOOGLE_REDIRECT_URI,
        'response_type': 'code',
        'scope': 'openid email profile',
        'state': state,
        'nonce': nonce,
        'code_challenge': _b64url(hashlib.sha256(verifier.encode('ascii')).digest()),
        'code_challenge_method': 'S256',
        'prompt': 'select_account',
    }
    return f'{AUTH_URL}?{urlencode(params)}'


def pop_flow(request):
    """Stanje toka se uvijek uklanja iz sesije (jednokratno), i kad je odgovor neispravan."""
    return request.session.pop(SESSION_KEY, None)


def finish(flow, params):
    """Provjerava odgovor s Googlea i vraća provjerene podatke iz id_tokena."""
    if not enabled():
        raise GoogleError(ERR_UNAVAILABLE)
    state = params.get('state')
    if not flow or not isinstance(state, str) or not hmac.compare_digest(state, flow.get('state', '')):
        raise GoogleError(ERR_FAILED, 'neispravan state')
    if int(time.time()) - int(flow.get('started', 0)) > FLOW_TTL:
        raise GoogleError(ERR_FAILED, 'tok je istekao')
    if params.get('error'):
        raise GoogleError(ERR_CANCELLED if params.get('error') == 'access_denied' else ERR_FAILED,
                          f"google: {str(params.get('error'))[:50]}")
    code = params.get('code')
    if not isinstance(code, str) or not code or len(code) > 1000:
        raise GoogleError(ERR_FAILED, 'nema koda')
    return verify_claims(_exchange(code, flow['verifier']), flow['nonce'])


def _exchange(code, verifier):
    body = urlencode({
        'code': code, 'client_id': settings.GOOGLE_CLIENT_ID, 'client_secret': settings.GOOGLE_CLIENT_SECRET,
        'redirect_uri': settings.GOOGLE_REDIRECT_URI, 'grant_type': 'authorization_code', 'code_verifier': verifier,
    }).encode('ascii')
    req = Request(TOKEN_URL, data=body, method='POST', headers={
        'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json'})
    try:
        with urlopen(req, timeout=10) as r:  # noqa: S310 - fiksan https URL
            data = json.loads(r.read(64 * 1024))
    except HTTPError as e:
        raise GoogleError(ERR_FAILED, f'token endpoint {e.code}') from None
    except (URLError, TimeoutError, ValueError, OSError):
        raise GoogleError(ERR_FAILED, 'token endpoint nedostupan') from None
    token = data.get('id_token') if isinstance(data, dict) else None
    if not isinstance(token, str):
        raise GoogleError(ERR_FAILED, 'nema id_tokena')
    return token


def _decode_payload(id_token):
    parts = id_token.split('.')
    if len(parts) != 3:
        raise GoogleError(ERR_FAILED, 'neispravan id_token')
    try:
        raw = base64.urlsafe_b64decode(parts[1] + '=' * (-len(parts[1]) % 4))
        claims = json.loads(raw)
    except (ValueError, TypeError):
        raise GoogleError(ERR_FAILED, 'neispravan id_token') from None
    if not isinstance(claims, dict):
        raise GoogleError(ERR_FAILED, 'neispravan id_token')
    return claims


def verify_claims(id_token, nonce):
    c = _decode_payload(id_token)
    now = time.time()
    client_id = settings.GOOGLE_CLIENT_ID
    aud = c.get('aud')
    if c.get('iss') not in ISSUERS:
        raise GoogleError(ERR_FAILED, 'iss')
    if not (aud == client_id or (isinstance(aud, list) and client_id in aud)):
        raise GoogleError(ERR_FAILED, 'aud')
    if isinstance(aud, list) and len(aud) > 1 and c.get('azp') != client_id:
        raise GoogleError(ERR_FAILED, 'azp')
    if 'azp' in c and c['azp'] != client_id:
        raise GoogleError(ERR_FAILED, 'azp')
    exp, iat = c.get('exp'), c.get('iat')
    if not isinstance(exp, (int, float)) or exp + CLOCK_SKEW < now:
        raise GoogleError(ERR_FAILED, 'exp')
    if not isinstance(iat, (int, float)) or iat > now + CLOCK_SKEW or now - iat > MAX_TOKEN_AGE:
        raise GoogleError(ERR_FAILED, 'iat')
    if not isinstance(c.get('nonce'), str) or not hmac.compare_digest(c['nonce'], nonce):
        raise GoogleError(ERR_FAILED, 'nonce')
    sub, email = c.get('sub'), c.get('email')
    if not isinstance(sub, str) or not sub or len(sub) > 255:
        raise GoogleError(ERR_FAILED, 'sub')
    if not isinstance(email, str) or '@' not in email or len(email) > 254:
        raise GoogleError(ERR_FAILED, 'email')
    if c.get('email_verified') is not True:
        raise GoogleError(ERR_UNVERIFIED, 'email nije potvrđen')
    return c


def _name(value, fallback=''):
    value = value.strip() if isinstance(value, str) else ''
    return (value or fallback)[:60]


def _allowed(user):
    return user.is_active and not user.is_system_admin and user.deleted_at is None


def _create_user(claims):
    email = claims['email'].strip().lower()
    user = User(
        email=email,
        first_name=_name(claims.get('given_name'), email.split('@')[0]),
        last_name=_name(claims.get('family_name')),     # ponekad ga nema; dopunjava se u onboardingu
    )
    user.set_unusable_password()
    user.full_clean(exclude=['password', 'last_name'])
    user.save()
    SocialIdentity.objects.create(user=user, provider=PROVIDER, subject=claims['sub'], email_at_link=email,
                                  last_used_at=timezone.now())
    return user


def sign_in(request, claims):
    """Prijavljuje (ili registruje) korisnika iz provjerenih podataka. Vraća (user, created)."""
    identity = SocialIdentity.objects.select_related('user').filter(provider=PROVIDER, subject=claims['sub']).first()
    if identity is not None:
        user = identity.user
        if not _allowed(user):
            audit(request, 'GOOGLE_ODBIJEN', 'user', user.pk, user=user, details='nalog nije dozvoljen')
            raise GoogleError(ERR_NOT_ALLOWED)
        SocialIdentity.objects.filter(pk=identity.pk).update(last_used_at=timezone.now())
        login(request, user, backend=BACKEND)          # nova sesija + novi CSRF token
        audit(request, 'GOOGLE_PRIJAVA', 'user', user.pk, user=user)
        return user, False

    email = claims['email'].strip().lower()
    if User.objects.filter(email__iexact=email).exists():
        audit(request, 'GOOGLE_ODBIJEN', 'user', details='email već ima nalog bez povezanog Googlea')
        raise GoogleError(ERR_EXISTS)
    try:
        with transaction.atomic():
            user = _create_user(claims)
    except IntegrityError:                     # istovremena registracija istog emaila ili sub-a
        raise GoogleError(ERR_EXISTS) from None
    login(request, user, backend=BACKEND)
    audit(request, 'GOOGLE_REGISTRACIJA', 'user', user.pk, user=user)
    return user, True


def link(request, flow, claims):
    """Povezuje Google s prijavljenim korisnikom koji je započeo tok (potvrdio lozinkom)."""
    user = request.user
    if not user.is_authenticated or user.pk != flow.get('user_id'):
        raise GoogleError(ERR_FAILED, 'drugi korisnik')
    if SocialIdentity.objects.filter(user=user, provider=PROVIDER).exists():
        raise GoogleError(ERR_ALREADY)
    if SocialIdentity.objects.filter(provider=PROVIDER, subject=claims['sub']).exists():
        audit(request, 'GOOGLE_ODBIJEN', 'user', user.pk, details='Google nalog je povezan s drugim nalogom')
        raise GoogleError(ERR_TAKEN)
    google_email = claims['email'].strip().lower()
    try:
        with transaction.atomic():
            SocialIdentity.objects.create(user=user, provider=PROVIDER, subject=claims['sub'],
                                          email_at_link=google_email, last_used_at=timezone.now())
    except IntegrityError:
        raise GoogleError(ERR_TAKEN) from None
    audit(request, 'GOOGLE_POVEZAN', 'user', user.pk)
    notifications.google_linked(user, google_email)


def unlink(request, user):
    deleted, _ = SocialIdentity.objects.filter(user=user, provider=PROVIDER).delete()
    if deleted:
        audit(request, 'GOOGLE_ODVEZAN', 'user', user.pk)
        notifications.google_unlinked(user)
    return bool(deleted)


def is_linked(user):
    return SocialIdentity.objects.filter(user=user, provider=PROVIDER).exists()


def linked_email(user):
    identity = SocialIdentity.objects.filter(user=user, provider=PROVIDER).first()
    return identity.email_at_link if identity else None
