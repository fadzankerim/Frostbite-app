"""Računa visinske podatke (Tour.terrain) za ture s rutom.

Zadano samo ture kojima podaci još nisu izračunati (pokreće se pri startu backenda). Nakon
preuzimanja novih pločica (`dem_download`) pokrenuti s --all, da se izračunaju i ture koje su
ranije sačuvane bez visina.
"""
from django.core.management.base import BaseCommand

from terrain import services
from tours.models import Tour


class Command(BaseCommand):
    help = 'Računa visinske podatke za ture s rutom.'

    def add_arguments(self, parser):
        parser.add_argument('--all', action='store_true', help='i ture koje već imaju podatke')

    def handle(self, *args, all=False, **opts):
        qs = Tour.objects.exclude(route=[])
        if not all:
            qs = qs.filter(terrain={})
        n = with_elevation = 0
        for tour in qs.only('pk', 'route', 'terrain').iterator(chunk_size=200):
            if services.refresh(tour)['elevation']:
                with_elevation += 1
            n += 1
        self.stdout.write(f'Visinski podaci: {n} tura ({with_elevation} s visinama).')
