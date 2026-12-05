"""Auth API za React frontend (/api/auth/).

Koristi Django forme i LockoutEmailBackend, pa važe sva pravila politike:
zaključavanje naloga, generička poruka greške, validatori lozinke, audit log,
nova sesija pri prijavi i bez otkrivanja postojećih naloga pri registraciji.

Tok u pregledaču:
  1. GET  /api/auth/csrf/      -> {"csrfToken": ...}; token se šalje u zaglavlju X-CSRFToken
  2. POST /api/auth/login/     -> podaci korisnika + NOVI csrfToken (Django ga mijenja pri prijavi)
  3. GET  /api/auth/me/        -> ko je prijavljen (ili authenticated: false)
  4. POST /api/auth/logout/    -> 204
"""
from urllib.parse import urlencode

from django.contrib.auth import login, logout, update_session_auth_hash
from django.db.models import Exists, Subquery
from django.http import HttpResponseRedirect
from django.utils import timezone
from django.middleware.csrf import get_token
from django.views.decorators.csrf import ensure_csrf_cookie
from django.utils.decorators import method_decorator
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from audit.log import audit
from frostbite.api import ApiView, form_errors
from notifications import events as notifications
from profiles import avatars

from .forms import BosnianPasswordChangeForm, LoginForm, ProfileForm, RegistrationForm
from .models import SocialIdentity, User
from .permissions import admin_clubs, guide_clubs
from . import deletion, google, password_reset as reset, privacy, sessions
from .export import export_data
from .services import REGISTER_DONE_MSG, register_hiker


def _menu_flags(user):
    """Uloge za meni i povezani Google nalog jednim upitom (umjesto pet). Ista pravila kao
    accounts.permissions (admin_clubs, guide_clubs, is_organizer) i google.linked_email."""
    from organizers.models import GuideProfile
    return (User.objects.filter(pk=user.pk).annotate(
        club_admin=Exists(admin_clubs(user)),
        club_guide=Exists(guide_clubs(user)),
        organizer=Exists(GuideProfile.objects.filter(user=user, status=GuideProfile.Status.APPROVED)),
        google_email=Subquery(SocialIdentity.objects.filter(user=user, provider=google.PROVIDER)
                              .values('email_at_link')[:1]),
    ).values('club_admin', 'club_guide', 'organizer', 'google_email').get())


def user_payload(user):
    """Podaci o prijavljenom korisniku za frontend. Uloge služe samo za prikaz menija -
    svaki API endpoint provjerava prava ponovo na serveru."""
    if not user.is_authenticated:
        return {'authenticated': False, 'user': None, 'googleLogin': google.enabled()}
    flags = _menu_flags(user)
    # isto kao permissions.is_organizer / is_guide, ali iz jednog upita (/me se zove pri svakom učitavanju)
    organizer = bool(flags['organizer'] and user.is_active and not user.is_system_admin)
    return {
        'authenticated': True,
        'googleLogin': google.enabled(),
        'user': {
            'id': user.pk,
            'email': user.email,
            'firstName': user.first_name,
            'lastName': user.last_name,
            'avatar': avatars.shown(user.avatar, avatars.HIKER_BY_CODE, avatars.DEFAULT_HIKER),
            'hasPassword': user.has_usable_password(),
            # sistemski admin nema profil planinara, pa ni onboarding
            'onboardingDone': user.onboarded_at is not None or user.is_system_admin,
            'googleEmail': flags['google_email'],
            'roles': {
                'systemAdmin': user.is_system_admin,
                'clubAdmin': flags['club_admin'],
                'guide': flags['club_guide'] or organizer,
                'organizer': organizer,
            },
        },
    }


@method_decorator(ensure_csrf_cookie, name='dispatch')
class CsrfView(ApiView):
    """Vraća CSRF token. Kolačić je HttpOnly, pa frontend token dobija samo ovdje."""
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({'csrfToken': get_token(request)})


class MeView(ApiView):
    permission_classes = [AllowAny]

    def get(self, request):
        payload = user_payload(request.user)
        if request.user.is_authenticated:
            payload['sessionSeconds'] = sessions.session_seconds(request._request)
        return Response(payload)


class LoginView(ApiView):
    """F06 - prijava emailom i lozinkom."""
    permission_classes = [AllowAny]

    def post(self, request):
        form = LoginForm(request._request, data={
            'username': request.data.get('email', ''),
            'password': request.data.get('password', ''),
        })
        if not form.is_valid():
            errors = form_errors(form)
            # neispravna prijava: samo generička poruka, bez detalja po poljima
            detail = (errors.get('__all__') or [next(iter(errors.values()))[0]])[0]
            return Response({'detail': detail}, status=status.HTTP_400_BAD_REQUEST)
        user = form.get_user()
        login(request._request, user)                # nova sesija + novi CSRF token
        sessions.apply_remember(request._request, user, sessions.remember_requested(request.data.get('remember')))
        return Response({**user_payload(user), 'csrfToken': get_token(request._request),
                         'sessionSeconds': sessions.session_seconds(request._request)})


class LogoutView(ApiView):
    """F06 - odjava. Sesija se briše na serveru."""
    permission_classes = [AllowAny]

    def post(self, request):
        logout(request._request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class RegisterView(ApiView):
    """F05 - registracija planinara. Isti odgovor bez obzira da li email već postoji."""
    permission_classes = [AllowAny]

    def post(self, request):
        if request.user.is_authenticated:
            return Response({'detail': 'Već ste prijavljeni.'}, status=status.HTTP_400_BAD_REQUEST)
        d = request.data
        form = RegistrationForm(data={
            'email': d.get('email', ''), 'first_name': d.get('firstName', ''),
            'last_name': d.get('lastName', ''), 'phone': d.get('phone', ''),
            'password1': d.get('password', ''), 'password2': d.get('passwordConfirm', ''),
        })
        if not form.is_valid():
            return Response({'errors': _api_field_names(form_errors(form))},
                            status=status.HTTP_400_BAD_REQUEST)
        register_hiker(request._request, form.cleaned_data)
        return Response({'detail': REGISTER_DONE_MSG}, status=status.HTTP_201_CREATED)


_FIELD_NAMES = {'first_name': 'firstName', 'last_name': 'lastName',
                'password1': 'password', 'password2': 'passwordConfirm'}


def _api_field_names(errors):
    return {_FIELD_NAMES.get(k, k): v for k, v in errors.items()}


# --- Profil i lozinka (F07, F08) -------------------------------------------------
_PROFILE_FIELDS = {  # API ime -> polje modela (ProfileForm određuje šta se smije mijenjati)
    'firstName': 'first_name', 'lastName': 'last_name', 'phone': 'phone',
    'emergencyContactName': 'emergency_contact_name', 'emergencyContactPhone': 'emergency_contact_phone',
    'healthNotes': 'health_notes',
}


def _profile_payload(user):
    return {'email': user.email, **{api: getattr(user, field) for api, field in _PROFILE_FIELDS.items()},
            'healthConsent': user.health_consent_at is not None,
            'healthConsentAt': user.health_consent_at.isoformat() if user.health_consent_at else None}


class ProfileView(ApiView):
    """F07 - vlastiti profil. Email, uloge i status se ne mogu mijenjati (nisu dio ProfileForm).
    Zdravstvene napomene vidi samo korisnik i vodič ture na koju je prijavljen."""

    def get(self, request):
        return Response(_profile_payload(request.user))

    def put(self, request):
        d = request.data if isinstance(request.data, dict) else {}
        data = {field: d.get(api, '') if isinstance(d.get(api, ''), str) else '' for api, field in _PROFILE_FIELDS.items()}
        form = ProfileForm(data, instance=request.user)
        if not form.is_valid():
            inv = {v: k for k, v in _PROFILE_FIELDS.items()}
            return Response({'errors': {inv.get(k, k): v for k, v in form_errors(form).items()}},
                            status=status.HTTP_400_BAD_REQUEST)
        user = form.save(commit=False)
        try:
            privacy.apply_health_consent(request._request, user, form.cleaned_data['health_notes'],
                                         d.get('healthConsent') is True)
        except privacy.ConsentError as e:
            request.user.refresh_from_db()
            return Response({'errors': {'healthConsent': [str(e)]}}, status=status.HTTP_400_BAD_REQUEST)
        user.save()
        audit(request._request, 'PROFIL_IZMJENA', 'user', request.user.pk)
        return Response({**_profile_payload(request.user), 'detail': 'Profil je sačuvan.'})


WRONG_PASSWORD = 'Lozinka nije ispravna.'


def _password_ok(request):
    d = request.data if isinstance(request.data, dict) else {}
    pw = d.get('password')
    return isinstance(pw, str) and 0 < len(pw) <= 128 and request.user.check_password(pw)


class ExportView(ApiView):
    """POST /api/me/export/ {"password"}: svi vlastiti podaci kao JSON. Potvrda lozinkom jer izvoz
    sadrži zdravstvene napomene (ukradena sesija sama nije dovoljna)."""

    def post(self, request):
        if not _password_ok(request):
            audit(request._request, 'IZVOZ_PODATAKA_ODBIJEN', 'user', request.user.pk)
            return Response({'errors': {'password': [WRONG_PASSWORD]}}, status=status.HTTP_400_BAD_REQUEST)
        audit(request._request, 'IZVOZ_PODATAKA', 'user', request.user.pk)
        return Response(export_data(request.user))


class DeleteAccountView(ApiView):
    """GET: šta još sprečava brisanje. POST {"password", "confirm": true}: nepovratna anonimizacija
    naloga (accounts/deletion.py) i odjava."""

    def get(self, request):
        return Response({'blockers': deletion.blockers(request.user)})

    def post(self, request):
        d = request.data if isinstance(request.data, dict) else {}
        if d.get('confirm') is not True:
            return Response({'errors': {'confirm': ['Potvrdite da razumijete da je brisanje nepovratno.']}},
                            status=status.HTTP_400_BAD_REQUEST)
        if not _password_ok(request):
            audit(request._request, 'BRISANJE_NALOGA_ODBIJENO', 'user', request.user.pk)
            return Response({'errors': {'password': [WRONG_PASSWORD]}}, status=status.HTTP_400_BAD_REQUEST)
        try:
            deletion.delete_account(request._request, request.user)
        except deletion.DeletionBlocked as e:
            return Response({'detail': str(e)}, status=status.HTTP_409_CONFLICT)
        logout(request._request)
        return Response({'detail': 'Nalog je obrisan. Hvala što ste planinarili s nama.'})


class LegalView(ApiView):
    """GET /api/legal/: verzija politike privatnosti i podaci o rukovaocu (iz okruženja)."""
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({'policyVersion': privacy.POLICY_VERSION, 'operator': privacy.operator()})


class PasswordResetRequestView(ApiView):
    """Obnavljanje lozinke, korak 1: kod na email. Isti odgovor bez obzira da li nalog postoji."""
    permission_classes = [AllowAny]

    def post(self, request):
        if not reset.enabled():
            return Response({'detail': reset.DISABLED_MSG}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        if request.user.is_authenticated:
            return Response({'detail': 'Već ste prijavljeni. Lozinku mijenjate na profilu.'}, status=status.HTTP_400_BAD_REQUEST)
        d = request.data if isinstance(request.data, dict) else {}
        email = d.get('email') if isinstance(d.get('email'), str) else ''
        if '@' not in email or len(email) > 254:
            return Response({'errors': {'email': ['Upišite ispravan email.']}}, status=status.HTTP_400_BAD_REQUEST)
        reset.request_reset(request._request, email)
        return Response({'detail': reset.REQUEST_DONE_MSG})


class PasswordResetConfirmView(ApiView):
    """Obnavljanje lozinke, korak 2: email, kod i nova lozinka. Korisnik se nakon toga prijavljuje."""
    permission_classes = [AllowAny]

    def post(self, request):
        if not reset.enabled():
            return Response({'detail': reset.DISABLED_MSG}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        if request.user.is_authenticated:
            return Response({'detail': 'Već ste prijavljeni. Lozinku mijenjate na profilu.'}, status=status.HTTP_400_BAD_REQUEST)
        d = request.data if isinstance(request.data, dict) else {}
        s = lambda k: d.get(k) if isinstance(d.get(k), str) else ''  # noqa: E731
        try:
            reset.confirm_reset(request._request, s('email'), s('code'), s('password'), s('passwordConfirm'))
        except reset.ResetError as e:
            body = {'detail': str(e)}
            if e.errors:
                body['errors'] = e.errors
            return Response(body, status=status.HTTP_400_BAD_REQUEST)
        return Response({'detail': reset.DONE_MSG})


class PasswordChangeView(ApiView):
    """F08 - promjena lozinke uz staru lozinku. Ostale sesije korisnika postaju nevažeće,
    trenutna ostaje (update_session_auth_hash)."""

    def post(self, request):
        d = request.data if isinstance(request.data, dict) else {}
        form = BosnianPasswordChangeForm(request.user, data={
            'old_password': d.get('oldPassword', ''),
            'new_password1': d.get('newPassword', ''),
            'new_password2': d.get('newPasswordConfirm', ''),
        })
        if not form.is_valid():
            names = {'old_password': 'oldPassword', 'new_password1': 'newPassword', 'new_password2': 'newPasswordConfirm'}
            return Response({'errors': {names.get(k, k): v for k, v in form_errors(form).items()}},
                            status=status.HTTP_400_BAD_REQUEST)
        user = form.save()
        update_session_auth_hash(request._request, user)
        notifications.password_changed(user)
        audit(request._request, 'LOZINKA_PROMJENA', 'user', user.pk)
        return Response({'detail': 'Lozinka je promijenjena.'})


# --- Prijava Googleom (accounts/google.py) -----------------------------------------
LOGIN_ERROR_PATH = '/prijava'
LINK_RESULT_PATH = '/postavke/sigurnost'


def _redirect(path, **query):
    return HttpResponseRedirect(f'{path}?{urlencode(query)}' if query else path)


class GoogleStartView(ApiView):
    """GET /api/auth/google/start/?next=/ture/5 -> 302 na Google. Obični link iz pregledača (bez fetcha),
    pa nema CSRF tokena; stanje toka (state, nonce, PKCE) je u sesiji."""
    permission_classes = [AllowAny]

    def get(self, request):
        next_path = google.safe_next(request.query_params.get('next', ''))
        if request.user.is_authenticated:
            return _redirect(next_path or '/')
        try:
            remember = sessions.remember_requested(request.query_params.get('zapamti'))
            return HttpResponseRedirect(google.begin(request._request, google.LOGIN, next_path, remember=remember))
        except google.GoogleError as e:
            return _redirect(LOGIN_ERROR_PATH, greska=e.code)


class GoogleCallbackView(ApiView):
    """GET /api/auth/google/callback/?code=...&state=... (Google vraća korisnika ovdje)."""
    permission_classes = [AllowAny]

    def get(self, request):
        req = request._request
        flow = google.pop_flow(req)
        intent = (flow or {}).get('intent', google.LOGIN)
        try:
            claims = google.finish(flow, request.query_params)
            if intent == google.LINK:
                google.link(req, flow, claims)
                return _redirect(LINK_RESULT_PATH, google='povezan')
            user, _created = google.sign_in(req, claims)
            sessions.apply_remember(req, user, bool(flow.get('remember')))
        except google.GoogleError as e:
            if e.details:
                audit(req, 'GOOGLE_GRESKA', 'user', details=f'{e.code}: {e.details}')
            if intent == google.LINK and request.user.is_authenticated:
                return _redirect(LINK_RESULT_PATH, greska=e.code)
            return _redirect(LOGIN_ERROR_PATH, greska=e.code)
        return _redirect(flow.get('next') or '/')


class GoogleLinkView(ApiView):
    """POST /api/me/google/link/ {"password"} -> {"url"}: početak povezivanja. Lozinka je obavezna da
    ukradena sesija ne bi mogla trajno dodati tuđi Google nalog."""

    def post(self, request):
        if request.user.is_system_admin:
            return Response({'detail': 'Sistemski admin se ne prijavljuje Googleom.'}, status=status.HTTP_403_FORBIDDEN)
        if not google.enabled():
            return Response({'detail': 'Prijava Googleom trenutno nije dostupna.'},
                            status=status.HTTP_503_SERVICE_UNAVAILABLE)
        if google.is_linked(request.user):
            return Response({'detail': 'Google nalog je već povezan.'}, status=status.HTTP_409_CONFLICT)
        if not _password_ok(request):
            audit(request._request, 'GOOGLE_POVEZIVANJE_ODBIJENO', 'user', request.user.pk)
            return Response({'errors': {'password': [WRONG_PASSWORD]}}, status=status.HTTP_400_BAD_REQUEST)
        return Response({'url': google.begin(request._request, google.LINK)})


class GoogleUnlinkView(ApiView):
    """POST /api/me/google/unlink/ {"password"}: odvezivanje. Samo uz lozinku, da nalog ne ostane bez
    načina prijave."""

    def post(self, request):
        if not request.user.has_usable_password():
            return Response({'detail': 'Prvo postavite lozinku, inače se nakon odvezivanja ne biste mogli prijaviti.'},
                            status=status.HTTP_409_CONFLICT)
        if not _password_ok(request):
            audit(request._request, 'GOOGLE_ODVEZIVANJE_ODBIJENO', 'user', request.user.pk)
            return Response({'errors': {'password': [WRONG_PASSWORD]}}, status=status.HTTP_400_BAD_REQUEST)
        if not google.unlink(request._request, request.user):
            return Response({'detail': 'Google nalog nije povezan.'}, status=status.HTTP_404_NOT_FOUND)
        return Response({**user_payload(request.user), 'detail': 'Google nalog je odvezan.'})


class PasswordSetView(ApiView):
    """POST /api/me/password/set/: lozinka za nalog koji je nema (registrovan Googleom).
    {} -> kod na email naloga; {"code", "password", "passwordConfirm"} -> lozinka postavljena.
    Kod na email (a ne samo sesija) dokazuje vlasništvo, kao kod obnavljanja lozinke."""

    def post(self, request):
        user = request.user
        if user.has_usable_password():
            return Response({'detail': 'Nalog već ima lozinku. Promijenite je u formi iznad.'},
                            status=status.HTTP_409_CONFLICT)
        if not reset.enabled():
            return Response({'detail': reset.DISABLED_MSG}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        d = request.data if isinstance(request.data, dict) else {}
        s = lambda k: d.get(k) if isinstance(d.get(k), str) else ''  # noqa: E731
        if not s('code'):
            reset.request_reset(request._request, user.email)
            return Response({'detail': f'Poslali smo kod na {user.email}. Kod važi 15 minuta.'})
        try:
            reset.confirm_reset(request._request, user.email, s('code'), s('password'), s('passwordConfirm'))
        except reset.ResetError as e:
            body = {'detail': str(e)}
            if e.errors:
                body['errors'] = e.errors
            return Response(body, status=status.HTTP_400_BAD_REQUEST)
        user.refresh_from_db()
        update_session_auth_hash(request._request, user)     # ova sesija ostaje, ostale se odjavljuju
        return Response({**user_payload(user), 'detail': 'Lozinka je postavljena.'})


class OnboardingView(ApiView):
    """POST /api/me/onboarding/: kraj onboardinga „Prvi uspon“. Podatke koraka čuvaju postojeći
    endpointi (profil, avatar, privatnost, o meni); ovdje se samo bilježi da je uspon završen.
    Ime i prezime su obavezni (nalog iz Googlea ponekad stigne bez prezimena)."""

    def post(self, request):
        user = request.user
        if not user.first_name.strip() or not user.last_name.strip():
            return Response({'detail': 'Upišite ime i prezime u prvom kampu.'}, status=status.HTTP_400_BAD_REQUEST)
        if user.onboarded_at is None:
            user.onboarded_at = timezone.now()
            user.save(update_fields=['onboarded_at'])
            audit(request._request, 'ONBOARDING_ZAVRSEN', 'user', user.pk)
        return Response(user_payload(user))
