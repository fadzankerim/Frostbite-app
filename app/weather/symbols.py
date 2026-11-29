"""Simboli MET Norway (npr. "lightrainshowers_day") -> vrsta za ikonicu, opis na bosanskom i težina."""

KINDS = ['clear', 'fair', 'partly', 'cloudy', 'fog', 'rain', 'sleet', 'snow', 'thunder']

_BASE = {
    'clearsky': ('clear', 'Vedro'),
    'fair': ('fair', 'Pretežno vedro'),
    'partlycloudy': ('partly', 'Djelimično oblačno'),
    'cloudy': ('cloudy', 'Oblačno'),
    'fog': ('fog', 'Magla'),
}
_WET = {  # vrsta: (slabo, umjereno, jako) za padavine i pljuskove
    'rain': (('Slaba kiša', 'Kiša', 'Jaka kiša'), ('Slabi pljuskovi', 'Pljuskovi', 'Jaki pljuskovi')),
    'sleet': (('Slaba susnježica', 'Susnježica', 'Jaka susnježica'),
              ('Slabi pljuskovi susnježice', 'Pljuskovi susnježice', 'Jaki pljuskovi susnježice')),
    'snow': (('Slab snijeg', 'Snijeg', 'Jak snijeg'),
             ('Slabi snježni pljuskovi', 'Snježni pljuskovi', 'Jaki snježni pljuskovi')),
}


def describe(symbol):
    """-> {'kind', 'label', 'night', 'severity'} (nepoznat simbol: oblačno)."""
    base, _, period = symbol.partition('_')
    night = period in ('night', 'polartwilight')
    if base in _BASE:
        kind, label = _BASE[base]
        return {'kind': kind, 'label': label, 'night': night, 'severity': KINDS.index(kind) * 3}
    intensity = 0 if base.startswith('light') else 2 if base.startswith('heavy') else 1
    showers = 'showers' in base
    if 'thunder' in base:
        wet = 'snow' if 'snow' in base else 'sleet' if 'sleet' in base else 'rain'
        label = {'rain': 'Grmljavina s kišom', 'sleet': 'Grmljavina sa susnježicom', 'snow': 'Grmljavina sa snijegom'}[wet]
        return {'kind': 'thunder', 'label': label, 'night': night, 'severity': KINDS.index('thunder') * 3 + intensity}
    for kind in ('sleet', 'snow', 'rain'):
        if kind in base:
            label = _WET[kind][1 if showers else 0][intensity]
            return {'kind': kind, 'label': label, 'night': night, 'severity': KINDS.index(kind) * 3 + intensity}
    return {'kind': 'cloudy', 'label': 'Oblačno', 'night': night, 'severity': KINDS.index('cloudy') * 3}
