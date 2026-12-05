"""Dodjeljuje bedževe za postojeću istoriju (idempotentno).

    manage.py badges_backfill            samo bedževi koji još nisu obrađeni (novi u katalogu)
    manage.py badges_backfill --all      svi bedževi (npr. nakon promjene uslova postojećeg pravila)

Backend ga pokreće pri svakom startu (docker-entrypoint.sh). Bez novih bedževa ne čita korisnike,
pa start ne traje duže kako korisnika ima više.
"""
from django.core.management.base import BaseCommand

from accounts.models import User
from badges.models import Badge
from badges.services import evaluate


class Command(BaseCommand):
    help = 'Dodjeljuje bedževe na osnovu postojećih podataka (samo novi bedževi, ili --all).'

    def add_arguments(self, parser):
        parser.add_argument('--all', action='store_true', help='provjeri sve bedževe, ne samo nove')

    def handle(self, *args, **opts):
        badges = Badge.objects.all() if opts['all'] else Badge.objects.filter(backfilled=False)
        codes = set(badges.values_list('code', flat=True))
        if not codes:
            self.stdout.write('Nema novih bedževa za dodjelu.')
            return
        total = 0
        for user in User.objects.filter(is_active=True).iterator():
            total += len(evaluate(user, codes=codes))
        Badge.objects.filter(code__in=codes).update(backfilled=True)
        self.stdout.write(self.style.SUCCESS(f'Dodijeljeno novih bedževa: {total}'))
