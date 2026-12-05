"""Šalje dospjela obavještenja iz outboxa. Pokreće ga Docker servis `notifier`
svake minute; prije slanja dodaje zakazana obavještenja (podsjetnici, upozorenja).

Bez EMAIL_HOST u produkciji slanje je isključeno: redovi ostaju u outboxu (i ističu po roku),
ništa se ne šalje i ne ispisuje u log.
"""
from importlib import import_module

from django.conf import settings
from django.core.management.base import BaseCommand

from notifications import inbox
from notifications.scheduled import schedule_due
from notifications.sender import send_due
from rides.services import purge as purge_rides


class Command(BaseCommand):
    help = 'Šalje dospjela obavještenja (email).'

    def handle(self, *args, **opts):
        scheduled = schedule_due()
        inbox.purge()                    # zvono radi i bez SMTP-a, pa se čisti i kad je slanje isključeno
        purge_rides()                    # dijeljenje prevoza: briše se dan nakon ture (P29)
        # istekle sesije (inače bi tabela rasla dok backend radi; clearsessions je samo pri startu).
        # Jedan DELETE po indeksu expire_date, pa je jeftino i svake minute.
        import_module(settings.SESSION_ENGINE).SessionStore.clear_expired()
        if not settings.NOTIFICATIONS_ENABLED:
            self.stdout.write(f'Slanje je isključeno (EMAIL_HOST nije postavljen). Zakazano: {scheduled}.')
            return
        sent, deferred, failed = send_due()
        if sent or deferred or failed or scheduled:
            self.stdout.write(f'Zakazano: {scheduled}, poslano: {sent}, odgođeno: {deferred}, greške: {failed}.')
