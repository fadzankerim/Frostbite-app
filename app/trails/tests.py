"""Katalog staza iz OpenStreetMapa: slaganje puteva, nepovjerljiv ulaz, uvoz i pretraga."""
import io
import json
import tempfile

from django.core.management import call_command
from django.test import SimpleTestCase, TestCase, override_settings
from django.utils import timezone

from panel.test_api_club import ClubApiBase

from . import osm
from .models import Trail


def way(*pts, role=''):
    return {'type': 'way', 'role': role, 'geometry': [{'lat': a, 'lon': b} for a, b in pts]}


def rel(osm_id, members, **tags):
    return {'type': 'relation', 'id': osm_id, 'tags': {'name': f'Staza {osm_id}', **tags}, 'members': members}


# ~1,1 km po 0,01° geografske širine
NORTH = [way((43.70, 18.2), (43.71, 18.2)), way((43.72, 18.2), (43.71, 18.2)), way((43.72, 18.2), (43.73, 18.2))]


class ParseTests(SimpleTestCase):
    def test_chains_ways_in_any_direction(self):
        row, why = osm.parse_relation(rel(1, NORTH, ref='T1', **{'from': 'Dom', 'to': 'Vrh'}))
        self.assertIsNone(why)
        self.assertEqual(row['route'][0], [43.7, 18.2])
        self.assertEqual(row['route'][-1], [43.73, 18.2])
        self.assertAlmostEqual(row['length_km'], 3.3, delta=0.1)
        self.assertEqual((row['ref'], row['from_name'], row['to_name']), ('T1', 'Dom', 'Vrh'))

    def test_first_way_oriented_towards_second(self):
        row, _ = osm.parse_relation(rel(2, [way((43.71, 18.2), (43.70, 18.2)), way((43.71, 18.2), (43.72, 18.2))]))
        self.assertEqual(row['route'][0], [43.7, 18.2])
        self.assertEqual(row['route'][-1], [43.72, 18.2])

    def test_side_roles_skipped(self):
        detour = way((43.70, 18.2), (43.70, 18.4), role='alternative')     # 16 km sporedno
        row, _ = osm.parse_relation(rel(3, NORTH + [detour]))
        self.assertAlmostEqual(row['length_km'], 3.3, delta=0.1)

    def test_rejected(self):
        self.assertEqual(osm.parse_relation({**rel(4, NORTH), 'tags': {}})[1], 'bez imena')
        self.assertEqual(osm.parse_relation(rel(5, [way((43.70, 18.2), (43.701, 18.2))]))[1],
                         'kraća od 1 km ili duža od 100 km')
        gap = [way((43.70, 18.2), (43.71, 18.2)), way((43.75, 18.2), (43.76, 18.2))]     # rupa ~4,4 km
        self.assertEqual(osm.parse_relation(rel(6, gap))[1], 'previše rupa između dijelova')
        self.assertEqual(osm.parse_relation({'type': 'way', 'id': 7})[1], 'nije relacija')
        self.assertEqual(osm.parse_relation(rel(8, []))[1], 'bez geometrije')

    def test_untrusted_input(self):
        bad = {'type': 'way', 'role': '', 'geometry': [{'lat': 'x', 'lon': 1}, {'lat': 95, 'lon': 1},
                                                         {'lat': True, 'lon': 1}, 'nije tačka']}
        row, _ = osm.parse_relation(rel(9, NORTH + [bad], name='Staza\u0007 <b>Vrh</b>‮', operator='x' * 500))
        self.assertEqual(row['name'], 'Staza <b>Vrh</b>')          # tekst ostaje tekst; React ga escapuje
        self.assertEqual(len(row['operator']), 150)
        self.assertAlmostEqual(row['length_km'], 3.3, delta=0.1)

    def test_prefers_bosnian_name_and_folds_search(self):
        row, _ = osm.parse_relation(rel(10, NORTH, **{'name:bs': 'Bjelašnica – Đokin toranj'}))
        self.assertEqual(row['name'], 'Bjelašnica – Đokin toranj')
        self.assertIn('bjelasnica', row['search_text'])
        self.assertIn('djokin', row['search_text'])

    def test_simplify_limits_points(self):
        pts = [(43.7 + i * 0.0001, 18.2 + (0.00005 if i % 2 else 0)) for i in range(3000)]
        out = osm.simplify(pts)
        self.assertLessEqual(len(out), 500)
        self.assertEqual((out[0], out[-1]), (pts[0], pts[-1]))


@override_settings(DEM_DIR=tempfile.gettempdir() + '/frostbite-test-nema-dem')
class ImportTests(TestCase):
    def setUp(self):
        from terrain import dem
        dem.reset_cache()
        self.addCleanup(dem.reset_cache)

    def run_import(self, elements, remark=None):
        data = {'elements': elements, **({'remark': remark} if remark else {})}
        with tempfile.NamedTemporaryFile('w', suffix='.json', delete=False) as f:
            json.dump(data, f)
        out = io.StringIO()
        call_command('trails_import', '--file', f.name, stdout=out, stderr=io.StringIO())
        return out.getvalue()

    def test_upsert_and_delete_only_when_complete(self):
        out = self.run_import([rel(1, NORTH), rel(2, NORTH), {**rel(3, NORTH), 'tags': {}}])
        self.assertIn('2 uvezeno', out)
        self.assertIn('bez imena: 1', out)
        t = Trail.objects.get(osm_id=1)
        self.assertEqual(t.terrain, {'elevation': None})            # u testu nema pločica visina

        self.run_import([rel(1, NORTH, name='Novo ime')], remark='runtime error: timeout')   # nepotpun
        self.assertEqual(Trail.objects.count(), 2)
        self.assertEqual(Trail.objects.get(osm_id=1).name, 'Novo ime')

        self.run_import([rel(1, NORTH), rel(5, NORTH)])                   # potpun: 2 je nestala
        self.assertEqual(set(Trail.objects.values_list('osm_id', flat=True)), {1, 5})

    def test_small_answer_does_not_empty_catalog(self):
        self.run_import([rel(i, NORTH) for i in range(1, 11)])
        self.run_import([rel(1, NORTH)])
        self.assertEqual(Trail.objects.count(), 10)

    def test_bad_json(self):
        from django.core.management.base import CommandError
        with tempfile.NamedTemporaryFile('w', suffix='.json', delete=False) as f:
            f.write('{"nije": "lista"}')
        with self.assertRaises(CommandError):
            call_command('trails_import', '--file', f.name, stdout=io.StringIO())


class TrailApiTests(ClubApiBase):
    def setUp(self):
        super().setUp()
        now = timezone.now()
        for osm_id, name in [(1, 'Bjelašnica – Hranisava'), (2, 'Treskavica: Pakleni zub'), (3, 'Igman šetnja')]:
            row, _ = osm.parse_relation(rel(osm_id, NORTH, name=name))
            Trail.objects.create(**row, imported_at=now)

    def test_search_without_diacritics(self):
        self.login(self.adminA)
        r = self.c.get(self.url('trails', self.A.pk), {'q': 'bjelasnica hranis'})
        self.assertEqual(r.status_code, 200)
        self.assertEqual([t['name'] for t in r.json()['results']], ['Bjelašnica – Hranisava'])
        self.assertIn('OpenStreetMap', r.json()['attribution'])
        self.assertEqual(len(self.c.get(self.url('trails', self.A.pk)).json()['results']), 3)
        self.assertNotIn('route', r.json()['results'][0])

    def test_detail_has_route_and_source(self):
        self.login(self.adminA)
        t = Trail.objects.get(osm_id=2)
        d = self.c.get(self.url('trail', self.A.pk, t.pk)).json()
        self.assertEqual(d['route'][0], [43.7, 18.2])
        self.assertEqual(d['osmUrl'], 'https://www.openstreetmap.org/relation/2')

    def test_only_club_admins(self):
        self.login(self.adminB)
        self.assertEqual(self.c.get(self.url('trails', self.A.pk)).status_code, 404)
        self.login(self.hiker)
        self.assertEqual(self.c.get(self.url('trails', self.A.pk)).status_code, 404)
        self.c.logout()
        self.assertIn(self.c.get(self.url('trails', self.A.pk)).status_code, (401, 403))
