"""Proračun rute iz DEM-a: sintetičke HGT pločice s poznatim terenom (bez vanjskih poziva)."""
import shutil
import tempfile
from array import array
from pathlib import Path

from django.test import SimpleTestCase, override_settings
from django.urls import reverse

from panel.test_api_club import ClubApiBase

from . import dem
from .stats import haversine_m, route_stats, walking_time_h

SIDE = 1201   # 3" pločica (manja od 1", brža za testove)


def write_tile(directory, name, height):
    """height(row, col) -> metri; red 0 je sjeverni rub."""
    a = array('h', (int(height(r, c)) for r in range(SIDE) for c in range(SIDE)))
    a.byteswap()   # HGT je big-endian
    (Path(directory) / f'{name}.hgt').write_bytes(a.tobytes())


class DemCase(SimpleTestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.dir = tempfile.mkdtemp()
        # N43E018: visina raste prema sjeveru 2 m po redu (~92,6 m) -> 2400 m po stepenu širine
        write_tile(cls.dir, 'N43E018', lambda r, c: 500 + (SIDE - 1 - r) * 2)
        # N44E018: ravno 1000 m sa šumom ±3 m (šahovnica)
        write_tile(cls.dir, 'N44E018', lambda r, c: 1000 + (3 if (r + c) % 2 else -3))
        cls.settings_override = override_settings(DEM_DIR=cls.dir)
        cls.settings_override.enable()
        dem.reset_cache()

    @classmethod
    def tearDownClass(cls):
        cls.settings_override.disable()
        dem.reset_cache()
        shutil.rmtree(cls.dir)
        super().tearDownClass()


class DemTests(DemCase):
    def test_elevation_and_interpolation(self):
        self.assertAlmostEqual(dem.elevation(43.0, 18.5), 500, delta=0.5)
        self.assertAlmostEqual(dem.elevation(43.5, 18.5), 1700, delta=1)
        self.assertAlmostEqual(dem.elevation(43.5 + 1 / 2400, 18.5), 1701, delta=0.6)   # pola ćelije

    def test_missing_tile_is_none(self):
        self.assertIsNone(dem.elevation(42.5, 18.5))

    def test_void_is_ignored(self):
        write_tile(self.dir, 'N45E018', lambda r, c: -32768)
        dem.reset_cache()
        self.assertIsNone(dem.elevation(45.5, 18.5))

    def test_bad_tile_size_is_ignored(self):
        (Path(self.dir) / 'N43E017.hgt').write_bytes(b'\x00' * 1000)
        dem.reset_cache()
        self.assertIsNone(dem.elevation(43.5, 17.5))


class StatsTests(DemCase):
    def test_uphill_route(self):
        s = route_stats([[43.4, 18.5], [43.5, 18.5]])        # 0,1° prema sjeveru, ~11,1 km
        self.assertAlmostEqual(s['lengthKm'], 11.1, delta=0.1)
        e = s['elevation']
        self.assertAlmostEqual(e['gainM'], 240, delta=6)
        self.assertLess(e['lossM'], 6)
        self.assertEqual(e['minM'], 1460)
        self.assertEqual(e['maxM'], 1700)
        self.assertEqual(e['startM'], 1460)
        self.assertAlmostEqual(e['steepestPct'], 2.16, delta=0.1)
        self.assertLessEqual(len(e['profile']), 202)
        self.assertEqual(e['profile'][0][0], 0.0)
        self.assertAlmostEqual(e['profile'][0][1], 1460, delta=2)   # izglađeno
        self.assertIn('SRTM', e['attribution'])

    def test_out_and_back(self):
        s = route_stats([[43.4, 18.5], [43.5, 18.5], [43.4, 18.5]])
        self.assertAlmostEqual(s['elevation']['gainM'], 240, delta=8)
        self.assertAlmostEqual(s['elevation']['lossM'], 240, delta=8)
        self.assertLess(s['elevation']['steepestPct'], 0)   # najstrmiji dio je spust (isti nagib, kasnije)

    def test_noise_does_not_inflate_gain(self):
        s = route_stats([[44.2, 18.2], [44.2, 18.4], [44.25, 18.3]])
        self.assertLess(s['elevation']['gainM'], 6)
        self.assertLess(s['elevation']['lossM'], 6)

    def test_without_dem_only_length_and_time(self):
        s = route_stats([[42.5, 18.5], [42.5, 18.6]])        # pločica ne postoji
        self.assertIsNone(s['elevation'])
        self.assertIsNone(s['suggested']['elevationGainM'])
        self.assertAlmostEqual(s['lengthKm'], 8.2, delta=0.1)
        self.assertEqual(s['suggested']['durationH'], 2.5)  # 8,2 km / 4 km/h = 2,05 h -> 2,5

    def test_partial_coverage_has_no_elevation(self):
        self.assertIsNone(route_stats([[42.9, 18.5], [43.1, 18.5]])['elevation'])

    def test_suggested_values(self):
        s = route_stats([[43.4, 18.5], [43.5, 18.5]])
        self.assertEqual(s['suggested']['lengthKm'], s['lengthKm'])
        self.assertEqual(s['suggested']['elevationGainM'], s['elevation']['gainM'])
        self.assertEqual(s['suggested']['durationH'] * 2 % 1, 0)        # zaokruženo na pola sata

    def test_empty(self):
        self.assertIsNone(route_stats([]))


class FormulaTests(SimpleTestCase):
    def test_din_33466(self):
        self.assertAlmostEqual(walking_time_h(12, 1200, 0), 5.5)   # 3 h horiz., 4 h vert. -> 4 + 1,5
        self.assertAlmostEqual(walking_time_h(12, 0, 0), 3)
        self.assertAlmostEqual(walking_time_h(10, 600, 600), 3.2 + 2.5 / 2)   # vert. 2 + 1,2 h; horiz. 2,5 h

    def test_haversine(self):
        self.assertAlmostEqual(haversine_m([43.0, 18.0], [44.0, 18.0]), 111195, delta=5)


class RouteStatsApiTests(ClubApiBase, DemCase):
    def test_admin_gets_stats(self):
        self.login(self.adminA)
        r = self.send('post', 'route_stats', self.A.pk, data={'route': [[43.4, 18.5], [43.5, 18.5]]})
        self.assertEqual(r.status_code, 200)
        self.assertAlmostEqual(r.json()['elevation']['gainM'], 240, delta=6)

    def test_other_club_is_404(self):
        self.login(self.adminB)
        r = self.send('post', 'route_stats', self.A.pk, data={'route': [[43.4, 18.5], [43.5, 18.5]]})
        self.assertEqual(r.status_code, 404)

    def test_guide_and_anonymous_denied(self):
        self.login(self.guideA)
        self.assertEqual(self.send('post', 'route_stats', self.A.pk, data={'route': [[43.4, 18.5], [43.5, 18.5]]}).status_code, 404)
        self.c.logout()
        r = self.c.post(reverse('api_manage:route_stats', args=[self.A.pk]), '{}', content_type='application/json')
        self.assertIn(r.status_code, (401, 403))

    def test_csrf_required(self):
        self.login(self.adminA)
        r = self.send('post', 'route_stats', self.A.pk, data={'route': [[43.4, 18.5], [43.5, 18.5]]}, csrf=False)
        self.assertEqual(r.status_code, 403)

    def test_invalid_route(self):
        self.login(self.adminA)
        for bad in (None, [], [[43.4, 18.5]], [[91, 0], [0, 0]], [['a', 'b'], [0, 0]], {'x': 1},
                    [[43.0, 18.0]] * 501):
            r = self.send('post', 'route_stats', self.A.pk, data={'route': bad})
            self.assertEqual(r.status_code, 400, bad)
            self.assertIn('route', r.json()['errors'])


class DownloadCommandTests(SimpleTestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir)

    def run_cmd(self, responses, *args):
        import gzip
        import io
        import os
        from unittest import mock
        from urllib.error import HTTPError

        from django.core.management import call_command

        def fake(req, timeout):
            body = responses[req.full_url.rsplit('/', 1)[1].split('.')[0]]
            if isinstance(body, int):
                raise HTTPError(req.full_url, body, 'x', {}, None)
            return io.BytesIO(gzip.compress(body))

        out = io.StringIO()
        with override_settings(DEM_DIR=self.dir), \
                mock.patch('terrain.management.commands.dem_download.urlopen', fake):
            call_command('dem_download', *args, stdout=out)
        return out.getvalue(), os

    def test_downloads_valid_skips_missing(self):
        good = b'\x00\x01' * (SIDE * SIDE)
        out, os = self.run_cmd({'N43E018': good, 'N43E019': 404}, '--lat', '43', '43', '--lng', '18', '19')
        path = Path(self.dir) / 'N43E018.hgt'
        self.assertEqual(path.read_bytes(), good)
        self.assertEqual(os.stat(path).st_mode & 0o777, 0o644)
        self.assertFalse((Path(self.dir) / 'N43E019.hgt').exists())
        self.assertIn('1 preuzeto', out)

    def test_corrupt_tile_is_rejected(self):
        from django.core.management.base import CommandError
        with self.assertRaises(CommandError):
            self.run_cmd({'N43E018': b'\x00' * 1000}, '--lat', '43', '43', '--lng', '18', '18')
        self.assertEqual(list(Path(self.dir).glob('*')), [])
