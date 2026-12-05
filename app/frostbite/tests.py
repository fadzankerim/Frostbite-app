"""Provjera zdravlja (/api/health/) za Docker healthcheck."""
from unittest import mock

from django.db.utils import OperationalError
from django.test import Client, TestCase, override_settings


class HealthTests(TestCase):
    def test_ok_without_session(self):
        r = Client().get('/api/health/')
        self.assertEqual((r.status_code, r.json()), (200, {'detail': 'ok'}))
        self.assertEqual(r['Cache-Control'], 'no-store')
        self.assertNotIn('sessionid', r.cookies)

    def test_database_down_is_503_without_details(self):
        with mock.patch('django.db.backends.utils.CursorWrapper.execute', side_effect=OperationalError('tajna poruka')):
            r = Client().get('/api/health/')
        self.assertEqual(r.status_code, 503)
        self.assertNotIn('tajna', r.content.decode())


class SeoTests(TestCase):
    def setUp(self):
        from datetime import timedelta

        from django.utils import timezone

        from accounts.models import User
        from clubs.models import Club
        from tours.models import Tour
        owner = User.objects.create_user('admin@drustvo.ba', 'Snijeg-Na-Bjelasnici-42', first_name='A', last_name='B')
        self.club = Club.objects.create(name='PD Vidljivo', city='Sarajevo', status=Club.Status.APPROVED, created_by=owner)
        self.pending = Club.objects.create(name='PD Na čekanju', city='Mostar', created_by=owner)
        now = timezone.now()

        def tour(name, status=Tour.Status.PUBLISHED):
            return Tour.objects.create(
                club=self.club, name=name, start_at=now + timedelta(days=5), registration_deadline=now + timedelta(days=4),
                meeting_point='Ilidža', difficulty=Tour.Difficulty.EASY, length_km=10, elevation_gain_m=500,
                duration_h=4, max_participants=10, status=status, created_by=owner)
        self.public = tour('Javna')
        self.draft = tour('Nacrt', Tour.Status.DRAFT)

    @override_settings(FROSTBITE_PUBLIC_URL='https://frostbite.example/')
    def test_sitemap_only_public_pages(self):
        r = Client().get('/api/seo/sitemap.xml')
        self.assertEqual(r.status_code, 200)
        xml = r.content.decode()
        self.assertIn(f'<loc>https://frostbite.example/ture/{self.public.pk}</loc>', xml)
        self.assertIn(f'<loc>https://frostbite.example/drustva/{self.club.pk}</loc>', xml)
        self.assertNotIn(f'/ture/{self.draft.pk}<', xml)
        self.assertNotIn(f'/drustva/{self.pending.pk}<', xml)

    @override_settings(FROSTBITE_PUBLIC_URL='https://frostbite.example')
    def test_robots(self):
        txt = Client().get('/api/seo/robots.txt').content.decode()
        self.assertIn('Disallow: /api/', txt)
        self.assertIn('Disallow: /postavke', txt)
        self.assertIn('Sitemap: https://frostbite.example/sitemap.xml', txt)
