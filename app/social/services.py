"""Faza B (handoff 6.6): tekst objave ture po mreži iz ŠABLONA na serveru (odluka 3, bez AI-ja).

Činjenice (datum, cijena, link) ubacuje šablon, pa su uvijek tačne. Tekst se samo PREDLAŽE:
admin ga pregleda, po želji izmijeni i sam podijeli. Ništa se ne objavljuje automatski.
Varijanta uvoda i poziva bira se po ID-u ture, pa je ista tura uvijek ista, a različite ture
ne zvuče jednako.
"""
import re
from dataclasses import dataclass
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.utils import timezone

from tours.models import Tour

PUBLIC_WINDOW_DAYS = 30   # tours/queries.public_tours: javnost vidi ture u narednih 30 dana

NETWORKS = [
    # ključ, naziv, najveća dužina teksta (Instagram ima tvrdu granicu 2200; ostalo je razumna mjera)
    ('facebook', 'Facebook', 5000),
    ('instagram', 'Instagram', 2200),
    ('whatsapp', 'WhatsApp', 1500),
    ('viber', 'Viber', 1500),
    ('email', 'Email', 4000),
]

DAYS = ['ponedjeljak', 'utorak', 'srijeda', 'četvrtak', 'petak', 'subota', 'nedjelja']
EXCERPT = 220

# Kontrolni znakovi, znakovi nulte širine i smjera teksta (lažno prikazan tekst, "Trojan Source")
_INVISIBLE = re.compile(r'[\x00-\x08\x0b-\x1f\x7f-\x9f​-‏‪-‮⁠-⁤⁦-⁩﻿]')


def clean(text, single_line=True):
    """Korisnički tekst kao običan, vidljiv tekst: bez kontrolnih i nevidljivih znakova."""
    text = _INVISIBLE.sub('', (text or '').replace('\r\n', '\n').replace('\r', '\n'))
    if single_line:
        return ' '.join(text.split())
    lines = [' '.join(line.split()) for line in text.split('\n')]
    return re.sub(r'\n{3,}', '\n\n', '\n'.join(lines)).strip()


def excerpt(text, limit=EXCERPT):
    text = clean(text)
    if len(text) <= limit:
        return text
    cut = text[:limit].rsplit(' ', 1)[0].rstrip('.,;:!?-–— ')
    return f'{cut}…'


def _num(value, decimals=1):
    """9.5 -> '9,5', 10.0 -> '10', 1200 -> '1.200' (bosanski zapis)."""
    value = Decimal(value)
    whole = value == value.to_integral_value()
    text = f'{value:,.0f}' if whole else f'{value:,.{decimals}f}'
    return text.replace(',', ' ').replace('.', ',').replace(' ', '.')


def price_text(price):
    return 'Besplatno' if Decimal(price) == 0 else f'{_num(price, 2)} KM'


def when(dt):
    local = timezone.localtime(dt)
    return f'{DAYS[local.weekday()]}, {local:%d.%m.%Y.} u {local:%H:%M}'


def hashtag(text):
    tag = re.sub(r'[^\w]', '', clean(text).lower().replace('_', ''))
    return f'#{tag}' if tag else ''


def tour_url(tour):
    return f'{settings.FROSTBITE_PUBLIC_URL.rstrip("/")}/ture/{tour.pk}'


def tour_link(tour, network):
    """Link na javnu stranicu ture; ?izvor= služi samo za brojanje prijava po mreži (bez praćenja)."""
    return f'{tour_url(tour)}?izvor={network}'


def public_from(tour):
    """Od kada je tura javno vidljiva (link iz objave tek tada radi za sve)."""
    return tour.start_at - timedelta(days=PUBLIC_WINDOW_DAYS)


@dataclass
class Facts:
    name: str
    club: str
    region: str
    date: str
    deadline: str
    meeting: str
    difficulty: str
    stats: str
    price: str
    members_only: bool
    excerpt: str


def facts(tour):
    stats = f'{_num(tour.length_km)} km · uspon {_num(tour.elevation_gain_m)} m · oko {_num(tour.duration_h)} h'
    return Facts(
        name=clean(tour.name), club=clean(tour.club.name), region=clean(tour.region),
        date=when(tour.start_at), deadline=when(tour.registration_deadline),
        meeting=clean(tour.meeting_point), difficulty=tour.get_difficulty_display().lower(),
        stats=stats, price=price_text(tour.price), members_only=tour.members_only,
        excerpt=excerpt(tour.description),
    )


INTROS = [
    '{club} vas poziva na turu „{name}“!',
    'Nova tura u planu: „{name}“ s društvom {club}.',
    'Pakujte ranac: „{name}“ je na rasporedu društva {club}.',
    'Planine zovu! {club} organizuje turu „{name}“.',
    'Pridružite nam se na turi „{name}“ ({club}).',
]
CALLS = [
    'Prijave su otvorene, broj mjesta je ograničen.',
    'Prijavite se na vrijeme, mjesta se brzo popune.',
    'Vidimo se na stazi!',
    'Ponesite dobru volju, ostalo je na planini.',
]


def _pick(options, tour, offset=0):
    return options[(tour.pk + offset) % len(options)]


def _fact_lines(f, bold=None):
    b = bold or (lambda s: s)
    lines = [
        f'📅 {b(f.date)}',
        f'📍 Polazak: {f.meeting}',
        f'🥾 Težina: {f.difficulty} · {f.stats}',
        f'💰 {f.price}',
        f'⏳ Prijave do: {f.deadline}',
    ]
    if f.members_only:
        lines.append('🔒 Samo za članove društva')
    return lines


def _text(network, tour, f):
    intro = _pick(INTROS, tour).format(club=f.club, name=f.name)
    call = _pick(CALLS, tour, offset=2)
    link = tour_link(tour, network)
    if network == 'facebook':
        parts = [f'⛰️ {intro}', f.excerpt, '\n'.join(_fact_lines(f)), call, f'Prijava: {link}']
    elif network == 'instagram':
        tags = ' '.join(t for t in ['#planinarenje', '#planine', hashtag(f.region), hashtag(f.club)] if t)
        parts = [f'⛰️ {intro}', '\n'.join(_fact_lines(f)), call, '🔗 Link za prijavu je u opisu profila.', tags]
    elif network == 'whatsapp':
        # *tekst* je podebljano u WhatsAppu; zvjezdice iz korisničkog teksta se uklanjaju da ne kvare oblik
        star = lambda s: s.replace('*', '')  # noqa: E731
        parts = [f'⛰️ *{star(f.name)}* ({star(f.club)})', '\n'.join(_fact_lines(f, bold=lambda s: f'*{s}*')),
                 f'Prijava: {link}']
    elif network == 'viber':
        parts = [f'⛰️ {f.name} ({f.club})', '\n'.join(_fact_lines(f)), f'Prijava: {link}']
    else:  # email
        parts = ['Zdravo,', intro, f.excerpt, '\n'.join(_fact_lines(f)), f'Detalji i prijava: {link}',
                 f'Pozdrav,\n{f.club}']
    return '\n\n'.join(p for p in parts if p)


class NotShareable(Exception):
    pass


def share_kit(tour):
    """Prijedlozi objave za sve mreže. Dijeliti se može samo objavljena tura (prijave otvorene)."""
    if tour.status != Tour.Status.PUBLISHED:
        raise NotShareable('Podijeliti se može samo objavljena tura s otvorenim prijavama.')
    f = facts(tour)
    posts = []
    for key, label, limit in NETWORKS:
        text = _text(key, tour, f)
        posts.append({'network': key, 'label': label, 'text': text[:limit], 'limit': limit,
                      'link': tour_link(tour, key)})
    return {
        'subject': f'{f.name} ({f.club}), {f.date}',
        'posts': posts,
        'publicFrom': public_from(tour),
        'facts': f,
    }
