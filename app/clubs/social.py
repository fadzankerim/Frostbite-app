"""Linkovi društva na društvenim mrežama (faza A, handoff 6.6).

Server prihvata samo https:// adrese na poznatim domenima svake mreže; za web stranicu društva
bilo koji javni domen (bez IP adrese, localhosta i porta). Adresa se normalizuje (mala slova u
domenu, bez fragmenta) i čuva kao običan tekst. Prikazuje se samo kao link (rel=noopener).
"""
import ipaddress
import re
from urllib.parse import urlsplit, urlunsplit

from django.core.exceptions import ValidationError

MAX_LENGTH = 200

# Ključ u API-ju -> polje modela Club
FIELDS = {
    'facebook': 'facebook_url',
    'instagram': 'instagram_url',
    'whatsapp': 'whatsapp_url',
    'viber': 'viber_url',
    'website': 'website_url',
}

# Dozvoljeni znakovi u URL-u (RFC 3986), bez navodnika, razmaka, <, >, \ i `
_URL_CHARS = re.compile(r"^[A-Za-z0-9\-._~:/?#\[\]@!$&()*+,;=%]+$")
_LABEL = re.compile(r'^(?!-)[a-z0-9-]{1,63}(?<!-)$')


# mreža -> (domeni, uslov za putanju, poruka); Viber ima dva oblika linka, provjera je u clean_link
_RULES = {
    'facebook': (
        {'facebook.com', 'www.facebook.com', 'm.facebook.com', 'web.facebook.com'},
        re.compile(r'^/(?!(sharer|share|dialog|login|plugins)(/|\.php|$))[^/]+(/.*)?$'),
        'Upišite adresu Facebook stranice ili grupe društva (https://www.facebook.com/...).'),
    'instagram': (
        {'instagram.com', 'www.instagram.com'},
        re.compile(r'^/[A-Za-z0-9._]{1,30}/?$'),
        'Upišite adresu Instagram profila društva (https://www.instagram.com/ime).'),
    'whatsapp': (
        {'whatsapp.com', 'www.whatsapp.com'},
        re.compile(r'^/channel/[A-Za-z0-9]{10,64}/?$'),
        'Upišite link WhatsApp kanala (https://whatsapp.com/channel/...).'),
    'viber': (
        {'invite.viber.com', 'vb.me'}, None,
        'Upišite link Viber zajednice (https://invite.viber.com/?g2=... ili https://vb.me/...).'),
}
_VIBER_INVITE_QUERY = re.compile(r'^g2?=[A-Za-z0-9_\-%]{8,200}(&.*)?$')
_VIBER_SHORT_PATH = re.compile(r'^/[A-Za-z0-9_\-]{2,64}/?$')

WEBSITE_ERROR = 'Upišite adresu web stranice društva (https://...).'
HTTPS_ERROR = 'Adresa mora počinjati sa https://.'


def _public_host(host):
    """Javni domen: ASCII oznake, barem jedna tačka, slovni TLD; bez IP adrese i lokalnih imena."""
    try:
        ipaddress.ip_address(host.strip('[]'))
        return False
    except ValueError:
        pass
    labels = host.split('.')
    if len(labels) < 2 or len(host) > 253:
        return False
    if labels[-1] in {'local', 'localhost', 'internal', 'lan', 'home', 'test', 'invalid', 'example'}:
        return False
    return all(_LABEL.match(lb) for lb in labels) and labels[-1].isalpha()


def clean_link(network, value):
    """Vraća normalizovanu adresu ili '' za prazno polje. Neispravna adresa -> ValidationError."""
    value = (value or '').strip()
    if not value:
        return ''
    message = WEBSITE_ERROR if network == 'website' else _RULES[network][2]
    if len(value) > MAX_LENGTH:
        raise ValidationError(f'Adresa može imati najviše {MAX_LENGTH} znakova.')
    if not _URL_CHARS.match(value):
        raise ValidationError(message)
    if not value.lower().startswith('https://'):
        raise ValidationError(HTTPS_ERROR)
    try:
        parts = urlsplit(value)
        port = parts.port
    except ValueError:
        raise ValidationError(message)
    host = (parts.hostname or '').lower()
    # korisnik/lozinka u adresi (https://facebook.com@zlo.ba) i port nisu dozvoljeni
    if parts.username is not None or parts.password is not None or port is not None or '@' in parts.netloc:
        raise ValidationError(message)
    path, query = parts.path, parts.query

    if network == 'website':
        if not _public_host(host):
            raise ValidationError(message)
    elif network == 'viber':
        if host == 'invite.viber.com':
            ok = path in ('', '/') and bool(_VIBER_INVITE_QUERY.match(query))
        else:
            ok = host == 'vb.me' and bool(_VIBER_SHORT_PATH.match(path)) and not query
        if not ok:
            raise ValidationError(message)
    else:
        hosts, path_re, _ = _RULES[network]
        if host not in hosts or not path_re.match(path):
            raise ValidationError(message)

    return urlunsplit(('https', host, path or '/', query, ''))


def links(club):
    """Popunjeni linkovi društva za javni profil, uvijek isti redoslijed ključeva."""
    return {key: getattr(club, field) for key, field in FIELDS.items() if getattr(club, field)}
