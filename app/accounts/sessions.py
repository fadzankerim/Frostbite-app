"""Trajanje sesije nakon prijave. Zadano: SESSION_COOKIE_AGE neaktivnosti i istek pri zatvaranju
pregledača. "Zapamti me": trajni kolačić s REMEMBER_ME_AGE neaktivnosti (svaki zahtjev ga produžava,
SESSION_SAVE_EVERY_REQUEST). Sistemski admin uvijek dobija zadanu, kraću sesiju."""
from django.conf import settings


def remember_requested(value):
    """Samo pravi JSON true (ili '1' iz linka za Google) znači "zapamti"; sve ostalo je ne."""
    return value is True or value == '1'


def apply_remember(request, user, remember):
    """Poziva se odmah NAKON login() (login pravi novu sesiju)."""
    if remember and not user.is_system_admin:
        request.session.set_expiry(settings.REMEMBER_ME_AGE)
    else:
        request.session.set_expiry(None)             # zadano: SESSION_COOKIE_AGE + zatvaranje pregledača


def session_seconds(request):
    """Koliko sekundi neaktivnosti sesija traje (frontend upozorava pred istek); None bez prijave."""
    if not request.user.is_authenticated:
        return None
    return request.session.get_expiry_age()
