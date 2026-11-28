"""Obavještenja u aplikaciji (zvono). Upisuje ih notify() (services.py); ovdje su upit, označavanje
kao pročitano i brisanje starih."""
import re
from datetime import timedelta

from django.conf import settings
from django.utils import timezone

from . import templates as tpl
from .categories import BY_CODE
from .models import InAppNotification

# Šabloni koji nikad ne idu u aplikaciju (sadrže tajnu)
EXCLUDED_TEMPLATES = {'lozinka_kod'}
LIST_LIMIT = 30
KEEP_READ = timedelta(days=30)
KEEP_ALL = timedelta(days=90)
_SAFE_PATH = re.compile(r'^/(?![/\\])[A-Za-z0-9\-._~/?=&%#]*$')


def relative_url(url):
    """Apsolutni link iz konteksta emaila -> putanja u aplikaciji; sve ostalo -> ''."""
    if not isinstance(url, str):
        return ''
    prefix = settings.FROSTBITE_PUBLIC_URL.rstrip('/')
    path = url[len(prefix):] if url.startswith(prefix + '/') else url
    return path if _SAFE_PATH.match(path) and len(path) <= 300 else ''


def build(user, category, template, ctx, visible_at, key=None):
    """Red za bulk_create, ili None za šablone koji ne idu u aplikaciju."""
    if template in EXCLUDED_TEMPLATES:
        return None
    try:
        title, body = tpl.subject(template, ctx), tpl.summary(template, ctx)
    except (KeyError, IndexError, ValueError):
        title, body = BY_CODE[category].label, ''
    return InAppNotification(user=user, category=category, template=template, title=title,
                             body=body if body != title else '', url=relative_url(ctx.get('url')),
                             key=key, visible_at=visible_at)


def visible(user, now=None):
    return InAppNotification.objects.filter(user=user, visible_at__lte=now or timezone.now())


def unread_count(user):
    return visible(user).filter(read_at__isnull=True).count()


def latest(user, limit=LIST_LIMIT):
    return list(visible(user)[:limit])


def mark_read(user, ids=None):
    """Označava vlastita obavještenja kao pročitana (sva ako ids nije dat). Tuđi ID-jevi se ignorišu."""
    qs = visible(user).filter(read_at__isnull=True)
    if ids is not None:
        qs = qs.filter(pk__in=ids)
    return qs.update(read_at=timezone.now())


def purge(now=None):
    now = now or timezone.now()
    old_read = InAppNotification.objects.filter(read_at__lt=now - KEEP_READ)
    too_old = InAppNotification.objects.filter(created_at__lt=now - KEEP_ALL)
    return old_read.delete()[0] + too_old.delete()[0]
