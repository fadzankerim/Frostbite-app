"""Katalog crtanih avatara. Crteži su u frontendu (AvatarArt, ClubEmblem) pod istim kodom; ovdje su
nazivi i nivo potreban za otključavanje. Server je jedini koji odlučuje šta je otključano."""
from dataclasses import dataclass


@dataclass(frozen=True)
class Avatar:
    code: str
    name: str
    level: int          # potreban nivo (1 = odmah)


HIKER = [
    Avatar('frosti', 'Frosti', 1),
    Avatar('lisica', 'Lisica', 1),
    Avatar('sova', 'Sova', 1),
    Avatar('jez', 'Jež', 2),
    Avatar('medvjed', 'Medvjed', 3),
    Avatar('vuk', 'Vuk', 4),
    Avatar('divokoza', 'Divokoza', 5),
    Avatar('ris', 'Ris', 6),
    Avatar('orao', 'Suri orao', 7),
    Avatar('frosti_skijas', 'Frosti skijaš', 8),
    Avatar('snjezni_leopard', 'Snježni leopard', 9),
    Avatar('zlatni_frosti', 'Zlatni Frosti', 10),
]
CLUB = [
    Avatar('vrh', 'Vrh', 1),
    Avatar('sator', 'Šator', 1),
    Avatar('kompas', 'Kompas', 1),
    Avatar('dom', 'Planinarski dom', 3),
    Avatar('zastava', 'Zastava na vrhu', 4),
    Avatar('orao', 'Orao', 5),
    Avatar('jeti', 'Jeti', 7),
    Avatar('zlatni_vrh', 'Zlatni vrh', 10),
]
HIKER_BY_CODE = {a.code: a for a in HIKER}
CLUB_BY_CODE = {a.code: a for a in CLUB}
DEFAULT_HIKER, DEFAULT_CLUB = 'frosti', 'vrh'


def catalog(items, level):
    return [{'code': a.code, 'name': a.name, 'level': a.level, 'unlocked': level >= a.level} for a in items]


def shown(code, by_code, default):
    """Kod za prikaz: nepoznat (npr. uklonjen iz kataloga) -> zadani."""
    return code if code in by_code else default
