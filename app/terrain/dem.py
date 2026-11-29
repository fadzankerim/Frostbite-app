"""Digitalni model terena (DEM): nadmorska visina za tačku, iz lokalnih HGT pločica.

Izvor je SRTM 1" (~30 m) iz javnog skupa Terrain Tiles na AWS-u (komanda `dem_download`). Pločica
pokriva 1°×1° i zove se po jugozapadnom uglu (npr. N43E018.hgt). Format: kvadratna mreža od 3601
(1") ili 1201 (3") redova, int16 big-endian, red 0 je sjeverni rub; -32768 znači "nema podatka".

Server ne zove vanjski servis pri proračunu: pločice su na disku (`DEM_DIR`), čitaju se preko
mmap-a i dijele se između zahtjeva u istom procesu. Nedostaje li pločica, visina je None.
"""
import math
import mmap
import os
import struct
import threading
from pathlib import Path

from django.conf import settings

VOID = -32768
SIDES = (3601, 1201)
ATTRIBUTION = 'Visine: SRTM (NASA/USGS), Mapzen Terrain Tiles'

_lock = threading.Lock()
_tiles: dict[str, 'Tile | None'] = {}


def tile_name(lat_floor, lng_floor):
    ns = 'N' if lat_floor >= 0 else 'S'
    ew = 'E' if lng_floor >= 0 else 'W'
    return f'{ns}{abs(lat_floor):02d}{ew}{abs(lng_floor):03d}'


class Tile:
    def __init__(self, path, lat_floor, lng_floor):
        size = os.path.getsize(path)
        side = math.isqrt(size // 2)
        if side not in SIDES or side * side * 2 != size:
            raise ValueError(f'{path.name}: neispravna veličina HGT pločice')
        self.side = side
        self.lat_top = lat_floor + 1
        self.lng_left = lng_floor
        with open(path, 'rb') as f:
            self.data = mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ)

    def _at(self, row, col):
        v = struct.unpack_from('>h', self.data, (row * self.side + col) * 2)[0]
        return None if v == VOID else v

    def elevation(self, lat, lng):
        """Bilinearna interpolacija između četiri susjedne ćelije."""
        n = self.side - 1
        y = (self.lat_top - lat) * n
        x = (lng - self.lng_left) * n
        r0 = min(max(int(y), 0), n - 1)
        c0 = min(max(int(x), 0), n - 1)
        dy = min(max(y - r0, 0.0), 1.0)
        dx = min(max(x - c0, 0.0), 1.0)
        a, b = self._at(r0, c0), self._at(r0, c0 + 1)
        c, d = self._at(r0 + 1, c0), self._at(r0 + 1, c0 + 1)
        if None in (a, b, c, d):
            vals = [v for v in (a, b, c, d) if v is not None]
            return sum(vals) / len(vals) if vals else None
        return (a * (1 - dx) * (1 - dy) + b * dx * (1 - dy) + c * (1 - dx) * dy + d * dx * dy)


def dem_dir():
    return Path(settings.DEM_DIR)


def _tile(lat_floor, lng_floor):
    name = tile_name(lat_floor, lng_floor)
    if name in _tiles:
        return _tiles[name]
    with _lock:
        if name not in _tiles:
            path = dem_dir() / f'{name}.hgt'
            try:
                _tiles[name] = Tile(path, lat_floor, lng_floor) if path.is_file() else None
            except (OSError, ValueError):
                _tiles[name] = None
        return _tiles[name]


def elevation(lat, lng):
    """Visina u metrima (float) ili None ako za tu tačku nema podataka."""
    t = _tile(math.floor(lat), math.floor(lng))
    return t.elevation(lat, lng) if t else None


def reset_cache():
    """Za testove i nakon preuzimanja novih pločica."""
    with _lock:
        _tiles.clear()
