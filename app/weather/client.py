"""Klijent za MET Norway Locationforecast 2.0 (compact). Samo standardna biblioteka.

Uslovi (api.met.no/doc/TermsOfService): identifikujući User-Agent, najviše 4 decimale koordinata,
poštovati Expires i slati If-Modified-Since. Odgovor se strogo provjerava i skraćuje na polja koja
prikazujemo; ništa iz njega ne ide u pregledač neprovjereno.
"""
import json
import math
import re
from datetime import datetime, timedelta, timezone as dt_timezone
from email.utils import parsedate_to_datetime
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from django.conf import settings

TIMEOUT_S = 4
MAX_BYTES = 2 * 1024 * 1024
MIN_TTL, MAX_TTL, DEFAULT_TTL = timedelta(minutes=10), timedelta(hours=6), timedelta(hours=1)
_SYMBOL = re.compile(r'^[a-z]{1,40}(_(day|night|polartwilight))?$')


class WeatherUnavailable(Exception):
    pass


def _open(req):
    """Odvojeno radi testova (mock)."""
    return urlopen(req, timeout=TIMEOUT_S)  # noqa: S310 - fiksan https URL iz postavki


def _num(v, lo, hi):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or not lo <= v <= hi:
        return None
    return round(float(v), 1)


def parse(data):
    """GeoJSON odgovor -> lista tačaka {t, temp, wind, dir, precip, hours, symbol}."""
    try:
        series = data['properties']['timeseries']
    except (KeyError, TypeError):
        raise WeatherUnavailable('neispravan odgovor')
    if not isinstance(series, list):
        raise WeatherUnavailable('neispravan odgovor')
    out = []
    for p in series[:200]:
        try:
            t = datetime.fromisoformat(str(p['time']).replace('Z', '+00:00'))
            instant = p['data']['instant']['details']
        except (KeyError, TypeError, ValueError):
            continue
        if t.tzinfo is None:
            continue
        nxt, hours = p['data'].get('next_1_hours'), 1
        if not isinstance(nxt, dict):
            nxt, hours = p['data'].get('next_6_hours'), 6
        if not isinstance(nxt, dict):
            continue
        symbol = (nxt.get('summary') or {}).get('symbol_code')
        temp = _num(instant.get('air_temperature'), -80, 60)
        if not isinstance(symbol, str) or not _SYMBOL.match(symbol) or temp is None:
            continue
        out.append({
            't': t.astimezone(dt_timezone.utc).isoformat(),
            'temp': temp,
            'wind': _num(instant.get('wind_speed'), 0, 100),
            'dir': _num(instant.get('wind_from_direction'), 0, 360),
            'precip': _num((nxt.get('details') or {}).get('precipitation_amount'), 0, 500) or 0.0,
            'hours': hours,
            'symbol': symbol,
        })
    if not out:
        raise WeatherUnavailable('prazna prognoza')
    return out


def _ttl(headers, now):
    try:
        expires = parsedate_to_datetime(headers.get('Expires', ''))
        ttl = expires - now
    except (TypeError, ValueError, IndexError):
        ttl = DEFAULT_TTL
    return min(max(ttl, MIN_TTL), MAX_TTL)


def fetch(lat, lng, last_modified='', now=None):
    """Vraća (series ili None ako nije izmijenjeno (304), expires_at, last_modified).
    Baca WeatherUnavailable za grešku mreže, statusa ili sadržaja."""
    now = now or datetime.now(dt_timezone.utc)
    url = f'{settings.WEATHER_API_URL}?{urlencode({"lat": f"{lat:.2f}", "lon": f"{lng:.2f}"})}'
    headers = {'User-Agent': settings.WEATHER_USER_AGENT, 'Accept': 'application/json'}
    if last_modified:
        headers['If-Modified-Since'] = last_modified
    try:
        with _open(Request(url, headers=headers)) as resp:
            body = resp.read(MAX_BYTES + 1)
            resp_headers = resp.headers
    except HTTPError as e:
        if e.code == 304:
            return None, now + _ttl(e.headers, now), last_modified
        raise WeatherUnavailable(f'HTTP {e.code}')
    except (OSError, ValueError) as e:            # URLError, timeout, SSL
        raise WeatherUnavailable(type(e).__name__)
    if len(body) > MAX_BYTES:
        raise WeatherUnavailable('prevelik odgovor')
    try:
        data = json.loads(body)
    except ValueError:
        raise WeatherUnavailable('neispravan JSON')
    lm = resp_headers.get('Last-Modified', '') or ''
    return parse(data), now + _ttl(resp_headers, now), lm[:40]
