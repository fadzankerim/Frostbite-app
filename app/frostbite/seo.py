"""robots.txt i sitemap.xml za tražilice. Nginx ih služi na /robots.txt i /sitemap.xml
(docker/nginx/default.conf). Adrese dolaze iz FROSTBITE_PUBLIC_URL.

U sitemapu su samo javne stranice: početna, ture, društva, privatnost, javne ture (iste kao
/api/tours/) i odobrena društva. Paneli, postavke, profili planinara i API se ne indeksiraju.
"""
from xml.sax.saxutils import escape

from django.conf import settings
from django.http import HttpResponse
from django.views.decorators.http import require_GET

from clubs.queries import approved_clubs
from tours.queries import public_tours

# stranice za prijavljene i pomoćne stranice: tražilici ne trebaju (i ionako traže prijavu)
PRIVATE_PATHS = ['/api/', '/postavke', '/profil', '/dobrodosli', '/moje-prijave', '/moja-clanstva', '/odabir',
                 '/planinari/', '/vodic', '/organizator', '/upravljanje', '/sistem', '/prevoz/', '/teren',
                 '/prijava', '/registracija', '/lozinka/', '/obavjestenja/', '/zabranjeno', '/drustva/novo']
STATIC_PAGES = ['/', '/ture', '/drustva', '/privatnost']


def _base():
    return settings.FROSTBITE_PUBLIC_URL.rstrip('/')


def _cached(resp, seconds=3600):
    resp['Cache-Control'] = f'public, max-age={seconds}'
    return resp


@require_GET
def robots_txt(request):
    lines = ['User-agent: *', *[f'Disallow: {p}' for p in PRIVATE_PATHS], '', f'Sitemap: {_base()}/sitemap.xml', '']
    return _cached(HttpResponse('\n'.join(lines), content_type='text/plain; charset=utf-8'))


@require_GET
def sitemap_xml(request):
    base = _base()
    urls = [(f'{base}{p}', None) for p in STATIC_PAGES]
    for pk, updated in public_tours().order_by('start_at').values_list('pk', 'updated_at'):
        urls.append((f'{base}/ture/{pk}', updated))
    for pk in approved_clubs().order_by('pk').values_list('pk', flat=True):
        urls.append((f'{base}/drustva/{pk}', None))
    body = ''.join(
        f'<url><loc>{escape(loc)}</loc>' + (f'<lastmod>{updated.date().isoformat()}</lastmod>' if updated else '') + '</url>'
        for loc, updated in urls)
    xml = ('<?xml version="1.0" encoding="UTF-8"?>\n'
           f'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{body}</urlset>')
    return _cached(HttpResponse(xml, content_type='application/xml; charset=utf-8'), 900)
