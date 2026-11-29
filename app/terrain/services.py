"""Visinski podaci uz turu (P25): izračunaju se iz rute pri čuvanju i čuvaju u `Tour.terrain`,
pa javna stranica ture ne računa ništa po zahtjevu.

`Tour.terrain` je {} dok nije izračunato, inače {'elevation': <dict iz route_stats> | None}.
None znači da za rutu nema visina (npr. pločice nisu preuzete); `terrain_backfill` to ponovi.
"""
from .stats import route_stats


def compute(route):
    stats = route_stats(route) if isinstance(route, list) and len(route) >= 2 else None
    return {'elevation': stats['elevation'] if stats else None}


def refresh(tour, save=True):
    tour.terrain = compute(tour.route)
    if save:
        tour.save(update_fields=['terrain'])
    return tour.terrain


def elevation_for(tour):
    """Za prikaz ture: profil, uspon, spust, najviša tačka i najstrmiji dio (bez koordinata).
    Ture sačuvane prije P25 (ili kroz seed komande) se izračunaju pri prvom prikazu."""
    if not tour.terrain and isinstance(tour.route, list) and len(tour.route) >= 2:
        refresh(tour)
    return (tour.terrain or {}).get('elevation') or None
