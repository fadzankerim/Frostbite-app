"""Preuzima HGT pločice visina za područje (zadano: BiH s rubom) u DEM_DIR.

Pokreće se ručno, jednom (i po potrebi za novo područje), na mašini s izlazom na internet.
Izvor je javni skup Terrain Tiles na AWS-u (SRTM 1", bez naloga). Pločice se raspakuju,
provjeri im se veličina i tek onda atomično preimenuju, pa prekinuto preuzimanje ne ostavlja
pokvarenu pločicu. Postojeće pločice se preskaču. Pločice koje ne postoje (more) se preskaču.
Nakon preuzimanja treba restartovati backend (procesi pamte koje pločice nedostaju).
"""
import gzip
import math
import os
import tempfile
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from django.core.management.base import BaseCommand, CommandError

from terrain import dem

SOURCE = 'https://s3.amazonaws.com/elevation-tiles-prod/skadi/{ns}/{name}.hgt.gz'
# BiH: ~42.55-45.28 N, 15.73-19.62 E
BIH = (42, 45, 15, 19)
MAX_GZ_BYTES = 40 * 1024 * 1024


class Command(BaseCommand):
    help = 'Preuzima pločice visina (SRTM HGT) u DEM_DIR.'

    def add_arguments(self, parser):
        parser.add_argument('--lat', nargs=2, type=int, metavar=('OD', 'DO'), default=BIH[:2],
                            help='geografska širina, cijeli stepeni (uključivo)')
        parser.add_argument('--lng', nargs=2, type=int, metavar=('OD', 'DO'), default=BIH[2:],
                            help='geografska dužina, cijeli stepeni (uključivo)')

    def handle(self, *args, lat, lng, **opts):
        target = dem.dem_dir()
        target.mkdir(parents=True, exist_ok=True)
        if (lat[1] - lat[0] + 1) * (lng[1] - lng[0] + 1) > 100:
            raise CommandError('Najviše 100 pločica odjednom.')
        done = skipped = missing = 0
        for la in range(lat[0], lat[1] + 1):
            for ln in range(lng[0], lng[1] + 1):
                name = dem.tile_name(la, ln)
                path = target / f'{name}.hgt'
                if path.is_file():
                    skipped += 1
                    continue
                url = SOURCE.format(ns=name[:3], name=name)
                try:
                    with urlopen(Request(url, headers={'User-Agent': 'frostbite-dem/1.0'}), timeout=60) as r:  # noqa: S310 - fiksan https izvor
                        raw = r.read(MAX_GZ_BYTES + 1)
                except HTTPError as e:
                    if e.code in (403, 404):
                        missing += 1
                        self.stdout.write(f'{name}: nema pločice (more ili izvan pokrivenosti)')
                        continue
                    raise CommandError(f'{name}: HTTP {e.code}') from e
                if len(raw) > MAX_GZ_BYTES:
                    raise CommandError(f'{name}: datoteka je prevelika')
                data = gzip.decompress(raw)
                side = math.isqrt(len(data) // 2)
                if side not in dem.SIDES or side * side * 2 != len(data):
                    raise CommandError(f'{name}: neispravna HGT pločica')
                fd, tmp = tempfile.mkstemp(dir=target, suffix='.part')
                with os.fdopen(fd, 'wb') as f:
                    f.write(data)
                os.chmod(tmp, 0o644)        # backend radi kao drugi korisnik i samo čita
                os.replace(tmp, path)
                done += 1
                self.stdout.write(f'{name}: preuzeto ({side}×{side})')
        dem.reset_cache()
        self.stdout.write(self.style.SUCCESS(
            f'Gotovo: {done} preuzeto, {skipped} već postoji, {missing} ne postoji. Restartujte backend.'))
