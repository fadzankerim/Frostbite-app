"""„O meni“ na javnom profilu (P32): kratak opis, grad i linkovi na mreže.

Tekst se prikazuje samo kao tekst (React ga escapuje). Linkovi su isključivo https:// adrese na
poznatim domenima (iste provjere kao za društva, clubs/social.py) ili javna web stranica; Strava
samo kao profil sportiste.
"""
import re
from urllib.parse import urlsplit

from django.core.exceptions import ValidationError

from clubs import social as club_social

BIO_MAX = 500
CITY_MAX = 80
NETWORKS = ('instagram', 'facebook', 'strava', 'website')
MESSAGES = {
    'instagram': 'Upišite adresu Instagram profila (https://www.instagram.com/ime).',
    'facebook': 'Upišite adresu Facebook profila (https://www.facebook.com/...).',
    'strava': 'Upišite adresu Strava profila (https://www.strava.com/athletes/...).',
    'website': 'Upišite adresu web stranice (https://...).',
}
_STRAVA_PATH = re.compile(r'^/athletes/[A-Za-z0-9_-]{1,40}/?$')


def clean_link(network, value):
    value = (value or '').strip() if isinstance(value, str) else ''
    if not value:
        return ''
    if network == 'strava':
        clean = club_social.clean_link('website', value)          # https, znakovi, bez porta i korisnika
        parts = urlsplit(clean)
        if parts.hostname not in ('strava.com', 'www.strava.com') or not _STRAVA_PATH.match(parts.path) or parts.query:
            raise ValidationError(MESSAGES['strava'])
        return clean
    try:
        return club_social.clean_link(network, value)
    except ValidationError as e:
        if club_social.HTTPS_ERROR in e.messages:
            raise
        raise ValidationError(MESSAGES[network])


def clean(data):
    """{bio, city, social, showClubs} iz zahtjeva -> (vrijednosti za model, greške po polju)."""
    errors, out = {}, {}
    for key, field, limit in (('bio', 'bio', BIO_MAX), ('city', 'city', CITY_MAX)):
        value = data.get(key, '')
        value = value.strip() if isinstance(value, str) else ''
        if len(value) > limit:
            errors[key] = [f'Najviše {limit} znakova.']
        out[field] = value
    social, raw = {}, data.get('social') if isinstance(data.get('social'), dict) else {}
    for net in NETWORKS:
        try:
            link = clean_link(net, raw.get(net))
        except ValidationError as e:
            errors[f'social.{net}'] = e.messages
            continue
        if link:
            social[net] = link
    out['social'] = social
    out['show_clubs'] = data.get('showClubs') is True
    return out, errors


def payload(user):
    return {'bio': user.bio, 'city': user.city, 'social': {k: v for k, v in (user.social or {}).items() if k in NETWORKS},
            'showClubs': user.show_clubs}
