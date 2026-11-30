"""Uvozi planinarske staze BiH iz OpenStreetMapa (Overpass API) u katalog.

    manage.py trails_import                  # preuzme s Overpassa (TRAILS_OVERPASS_URL)
    manage.py trails_import --file x.json    # iz sačuvanog odgovora (bez mreže)

Pokreće se ručno ili periodično (npr. mjesečno), nikad iz zahtjeva korisnika. Staze se ažuriraju po
OSM ID-u; staze kojih više nema se brišu, ali samo ako je odgovor potpun (bez greške Overpassa i
ne manje od MIN_KEEP_SHARE postojećih), da prekinut upit ne isprazni katalog. Ture se ne diraju
(kopiraju rutu, nisu vezane za stazu).
"""
import json
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from terrain import services as terrain
from trails import osm
from trails.models import Trail

MAX_BYTES = 50 * 1024 * 1024
MIN_KEEP_SHARE = 0.8


def fetch():
    body = urlencode({'data': osm.QUERY}).encode()
    req = Request(settings.TRAILS_OVERPASS_URL, data=body,
                  headers={'User-Agent': settings.TRAILS_USER_AGENT, 'Content-Type': 'application/x-www-form-urlencoded'})
    with urlopen(req, timeout=300) as r:  # noqa: S310 - fiksan https URL iz postavki
        raw = r.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise CommandError('Odgovor Overpassa je prevelik.')
    return raw


class Command(BaseCommand):
    help = 'Uvozi planinarske staze (OSM route=hiking) za BiH u katalog.'

    def add_arguments(self, parser):
        parser.add_argument('--file', help='sačuvan JSON odgovor Overpassa umjesto preuzimanja')

    def handle(self, *args, file=None, **opts):
        if file:
            with open(file, 'rb') as f:
                raw = f.read(MAX_BYTES + 1)
        else:
            raw = fetch()
        try:
            data = json.loads(raw)
        except ValueError as e:
            raise CommandError('Odgovor nije ispravan JSON.') from e
        if not isinstance(data, dict) or not isinstance(data.get('elements'), list):
            raise CommandError('Odgovor nema listu elemenata.')
        complete = not data.get('remark')            # Overpass javlja timeout/grešku u "remark"
        if not complete:
            self.stderr.write(f'Overpass: {osm.clean_text(data.get("remark"), 200)}')

        parsed, skipped = {}, {}
        for el in data['elements']:
            if not isinstance(el, dict):
                continue
            row, why = osm.parse_relation(el)
            if row:
                parsed[row['osm_id']] = row
            else:
                skipped[why] = skipped.get(why, 0) + 1

        now = timezone.now()
        existing = Trail.objects.count()
        with transaction.atomic():
            for row in parsed.values():
                old = Trail.objects.filter(osm_id=row['osm_id']).only('route', 'terrain').first()
                defaults = {**row, 'imported_at': now}
                if old is None or old.route != row['route'] or not old.terrain:
                    defaults['terrain'] = terrain.compute(row['route'])
                Trail.objects.update_or_create(osm_id=row['osm_id'], defaults=defaults)
            removed = 0
            if complete and len(parsed) >= MIN_KEEP_SHARE * existing:
                removed, _ = Trail.objects.exclude(osm_id__in=list(parsed)).delete()
            elif existing:
                self.stderr.write('Odgovor nije potpun: postojeće staze se ne brišu.')
        why = ', '.join(f'{k}: {v}' for k, v in sorted(skipped.items())) or 'nema'
        self.stdout.write(self.style.SUCCESS(
            f'Staze: {len(parsed)} uvezeno/ažurirano, {removed} uklonjeno. Preskočeno: {why}.'))
