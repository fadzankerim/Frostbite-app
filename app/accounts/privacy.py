"""Politika privatnosti i saglasnost za zdravstvene napomene.

Zdravstvene napomene su posebna kategorija ličnih podataka: čuvaju se samo uz izričitu saglasnost
korisnika (kvačica na profilu). Povlačenje saglasnosti briše napomene. Vodič vidi napomene samo
ako saglasnost postoji. Davanje i povlačenje se bilježi u evidenciji aktivnosti.

Podatke o rukovaocu (ko odgovara za podatke) daje okruženje (FROSTBITE_OPERATOR_*), ne kod.
"""
from django.conf import settings
from django.utils import timezone

from audit.log import audit

# Datum posljednje izmjene teksta politike (frontend/src/pages/PrivacyPage.tsx). Mijenja se uz tekst.
POLICY_VERSION = '2026-11-30'

CONSENT_REQUIRED = ('Zdravstvene napomene čuvamo samo uz vašu izričitu saglasnost. '
                    'Označite saglasnost ili ostavite polje prazno.')


class ConsentError(Exception):
    pass


def operator():
    name = settings.FROSTBITE_OPERATOR_NAME
    return {
        'configured': bool(name and settings.FROSTBITE_OPERATOR_EMAIL),
        'name': name, 'email': settings.FROSTBITE_OPERATOR_EMAIL, 'address': settings.FROSTBITE_OPERATOR_ADDRESS,
    }


def apply_health_consent(request, user, notes, consent):
    """Usklađuje napomene i saglasnost prije snimanja profila (user se snima kod pozivaoca).
    - napomene bez saglasnosti: greška (ništa se ne snima);
    - saglasnost data prvi put: bilježi se vrijeme i audit;
    - saglasnost povučena: napomene se brišu, audit."""
    notes = (notes or '').strip()
    if notes and not consent:
        raise ConsentError(CONSENT_REQUIRED)
    if consent and not user.health_consent_at:
        user.health_consent_at = timezone.now()
        audit(request, 'SAGLASNOST_ZDRAVLJE_DATA', 'user', user.pk, details=f'politika={POLICY_VERSION}')
    elif not consent and user.health_consent_at:
        user.health_consent_at = None
        audit(request, 'SAGLASNOST_ZDRAVLJE_POVUCENA', 'user', user.pk)
    user.health_notes = notes if consent else ''


def shared_health_notes(user):
    """Napomene koje smije vidjeti vodič: samo uz važeću saglasnost."""
    return user.health_notes if user.health_consent_at else ''
