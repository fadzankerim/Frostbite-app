"""Pregled linka ture za društvene mreže (/api/tours/<id>/preview/).

Facebook, WhatsApp, Viber i ostali ne izvršavaju JavaScript, pa u React aplikaciji vide samo
generički naslov. Nginx (docker/nginx/default.conf) njihove botove za /ture/<id> šalje ovdje: mala
HTML stranica s Open Graph oznakama (naziv, termin, regija, težina). Samo javne ture, kao i ostali
javni API; sav tekst je HTML-escapiran. Čovjek koji ipak otvori ovu adresu odmah ide na stranicu ture.
"""
from django.conf import settings
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.html import escape
from django.views.decorators.http import require_GET

from .queries import public_tours

DESCRIPTION_LIMIT = 200


def _shorten(text, limit=DESCRIPTION_LIMIT):
    text = ' '.join(text.split())
    return text if len(text) <= limit else text[:limit - 1].rstrip() + '…'


def preview_text(tour):
    start = timezone.localtime(tour.start_at)
    facts = [f'{start:%d. %m. %Y.} u {start:%H:%M}', tour.region, tour.get_difficulty_display(),
             f'{tour.length_km} km', tour.host_name]
    summary = ' · '.join(f for f in facts if f)
    return _shorten(f'{summary}. {tour.description}' if tour.description.strip() else summary)


@require_GET
def tour_preview(request, pk):
    tour = get_object_or_404(public_tours(), pk=pk)
    url = f'{settings.FROSTBITE_PUBLIC_URL.rstrip("/")}/ture/{tour.pk}'
    title = escape(f'{tour.name} · Frostbite')
    desc = escape(preview_text(tour))
    u = escape(url)
    html = ('<!doctype html><html lang="bs"><head><meta charset="utf-8">'
            f'<title>{title}</title>'
            f'<meta name="description" content="{desc}">'
            '<meta property="og:type" content="website">'
            '<meta property="og:site_name" content="Frostbite">'
            '<meta property="og:locale" content="bs_BA">'
            f'<meta property="og:title" content="{escape(tour.name)}">'
            f'<meta property="og:description" content="{desc}">'
            f'<meta property="og:url" content="{u}">'
            '<meta name="twitter:card" content="summary">'
            f'<link rel="canonical" href="{u}">'
            f'<meta http-equiv="refresh" content="0;url={u}">'
            f'</head><body><h1>{escape(tour.name)}</h1><p>{desc}</p><p><a href="{u}">Otvori turu</a></p>'
            '</body></html>')
    resp = HttpResponse(html, content_type='text/html; charset=utf-8')
    # kratak keš: botovi često traže isti link više puta, a podaci ture se rijetko mijenjaju
    resp['Cache-Control'] = 'public, max-age=300'
    return resp
