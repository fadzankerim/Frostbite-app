"""Iskustvo, nivoi i avatari: računa ih server iz potvrđenih podataka."""
import json
from datetime import timedelta

from django.test import Client
from django.urls import reverse
from django.utils import timezone

from audit.models import AuditLog
from badges.models import Badge, UserBadge
from panel.test_base import Base
from tours.models import Tour, TourGuide, TourRegistration

from . import avatars, levels


class LevelTests(Base):
    def done(self, club, **kw):
        past = timezone.now() - timedelta(days=10)
        return self.tour(club, start_at=past, registration_deadline=past - timedelta(days=1), status=Tour.Status.DONE, **kw)

    def test_xp_only_from_confirmed_data(self):
        self.assertEqual(levels.user_xp(self.hiker), 0)                # prijava (setUp) ne donosi ništa
        t = self.done(self.A, difficulty=Tour.Difficulty.HARD, length_km=12, elevation_gain_m=900)
        reg = TourRegistration.objects.create(tour=t, user=self.hiker, attendance='NIJE_DOSAO')
        self.assertEqual(levels.user_xp(self.hiker), 0)
        TourRegistration.objects.filter(pk=reg.pk).update(attendance='PRISUSTVOVAO')
        self.assertEqual(levels.user_xp(self.hiker), 120 + 24 + 36)
        Tour.objects.filter(pk=t.pk).update(status=Tour.Status.CANCELLED)
        self.assertEqual(levels.user_xp(self.hiker), 0)

    def test_badges_and_guiding(self):
        badge = Badge.objects.filter(tier=2).first() or Badge.objects.create(code='x', name='X', description='d', role='PLANINAR', tier=2, icon='peak')
        UserBadge.objects.create(user=self.guideA, badge=badge)
        TourGuide.objects.create(tour=self.done(self.A), user=self.guideA, status=TourGuide.Status.APPROVED)
        self.assertEqual(levels.user_xp(self.guideA), levels.BADGE_XP * badge.tier + levels.GUIDE_XP)
        self.assertEqual(levels.user_xp(self.sys), 0)

    def test_levels_table(self):
        self.assertEqual(levels.level_for(0)['level'], 1)
        self.assertEqual(levels.level_for(149)['next'], 150)
        lvl = levels.level_for(150)
        self.assertEqual((lvl['level'], lvl['name'], lvl['floor'], lvl['next']), (2, 'Šumski izletnik', 150, 400))
        top = levels.level_for(10 ** 6)
        self.assertEqual((top['level'], top['next']), (levels.MAX_LEVEL, None))

    def test_club_xp(self):
        t = self.done(self.A)
        TourRegistration.objects.create(tour=t, user=self.hiker, attendance='PRISUSTVOVAO')
        TourRegistration.objects.create(tour=t, user=self.guideA2, attendance='NIJE_DOSAO')
        self.assertEqual(levels.club_xp(self.A), levels.CLUB_TOUR_XP + levels.CLUB_PERSON_XP)
        self.assertEqual(levels.club_xp(self.B), 0)

    def test_catalog_consistency(self):
        for items in (avatars.HIKER, avatars.CLUB):
            codes = [a.code for a in items]
            self.assertEqual(len(codes), len(set(codes)))
            self.assertEqual(sum(1 for a in items if a.level == 1), 3)      # tri odmah otključana
            self.assertTrue(all(1 <= a.level <= levels.MAX_LEVEL for a in items))


class AvatarApiTests(Base):
    def setUp(self):
        super().setUp()
        self.c = Client(enforce_csrf_checks=True)
        self.c.force_login(self.hiker)
        self.c.get(reverse('api_auth:csrf'))
        self.token = self.c.cookies['csrftoken'].value

    def put(self, data, csrf=True):
        return self.c.put(reverse('api_me:avatar'), json.dumps(data), content_type='application/json',
                          headers={'X-CSRFToken': self.token} if csrf else {})

    def test_catalog_and_unlocked_choice(self):
        d = self.c.get(reverse('api_me:avatar')).json()
        self.assertEqual((d['avatar'], d['level']['level']), ('frosti', 1))
        self.assertEqual([a['code'] for a in d['catalog'] if a['unlocked']], ['frosti', 'lisica', 'sova'])
        r = self.put({'avatar': 'lisica'})
        self.assertEqual(r.status_code, 200, r.content)
        self.hiker.refresh_from_db()
        self.assertEqual(self.hiker.avatar, 'lisica')
        self.assertEqual(self.c.get(reverse('api_auth:me')).json()['user']['avatar'], 'lisica')
        self.assertTrue(AuditLog.objects.filter(action='PROFIL_AVATAR', details='lisica').exists())

    def test_locked_unknown_and_csrf(self):
        r = self.put({'avatar': 'zlatni_frosti'})
        self.assertEqual(r.status_code, 400)
        self.assertIn('nivou 10', r.json()['detail'])
        for bad in [{'avatar': 'nepostoji'}, {'avatar': 5}, {}, {'avatar': None}]:
            self.assertEqual(self.put(bad).status_code, 400, bad)
        self.assertEqual(self.put({'avatar': 'sova'}, csrf=False).status_code, 403)
        self.hiker.refresh_from_db()
        self.assertEqual(self.hiker.avatar, 'frosti')

    def test_unlocks_with_level(self):
        past = timezone.now() - timedelta(days=10)
        for i in range(2):
            t = self.tour(self.A, name=f'T{i}', start_at=past, registration_deadline=past - timedelta(days=1),
                          status=Tour.Status.DONE, difficulty=Tour.Difficulty.VERY_HARD, length_km=20, elevation_gain_m=1500)
            TourRegistration.objects.create(tour=t, user=self.hiker, attendance='PRISUSTVOVAO')
        self.assertEqual(levels.user_level(self.hiker)['level'], 3)        # 2 × (160 + 40 + 60) = 520
        self.assertEqual(self.put({'avatar': 'medvjed'}).status_code, 200)
        self.assertEqual(self.put({'avatar': 'vuk'}).status_code, 400)

    def test_anonymous(self):
        self.c.logout()
        self.assertEqual(self.c.get(reverse('api_me:avatar')).status_code, 403)


class ClubAvatarTests(Base):
    def setUp(self):
        super().setUp()
        self.c = Client()

    def test_admin_picks_unlocked_emblem_public_sees_it(self):
        self.c.force_login(self.adminA)
        url = reverse('api_manage:avatar', args=[self.A.pk])
        d = self.c.get(url).json()
        self.assertEqual((d['avatar'], d['level']['level']), ('vrh', 1))
        self.assertEqual([a['code'] for a in d['catalog'] if a['unlocked']], ['vrh', 'sator', 'kompas'])
        r = self.c.put(url, json.dumps({'avatar': 'kompas'}), content_type='application/json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertTrue(AuditLog.objects.filter(action='DRUSTVO_GRB', entity_id=self.A.pk).exists())
        bad = self.c.put(url, json.dumps({'avatar': 'zlatni_vrh'}), content_type='application/json')
        self.assertEqual(bad.status_code, 400)
        self.assertIn('nivou društva 10', bad.json()['detail'])
        self.c.logout()
        self.assertEqual(self.c.get(reverse('api_clubs:detail', args=[self.A.pk])).json()['avatar'], 'kompas')
        listed = {c['id']: c['avatar'] for c in self.c.get(reverse('api_clubs:list')).json()['results']}
        self.assertEqual(listed[self.A.pk], 'kompas')
        self.assertEqual(self.c.get(reverse('api_clubs:detail', args=[self.A.pk])).json()['level']['name'], 'Novo društvo')

    def test_other_club_admin_cannot(self):
        self.c.force_login(self.adminB)
        url = reverse('api_manage:avatar', args=[self.A.pk])
        self.assertEqual(self.c.get(url).status_code, 404)
        self.assertEqual(self.c.put(url, json.dumps({'avatar': 'sator'}), content_type='application/json').status_code, 404)
        self.c.force_login(self.hiker)
        self.assertEqual(self.c.get(url).status_code, 404)

    def test_unlocks_with_club_level(self):
        past = timezone.now() - timedelta(days=10)
        for i in range(3):
            t = self.tour(self.A, name=f'D{i}', start_at=past, registration_deadline=past - timedelta(days=1), status=Tour.Status.DONE)
            TourRegistration.objects.create(tour=t, user=self.hiker, attendance='PRISUSTVOVAO')
        self.assertEqual(levels.club_level(self.A)['level'], 2)                 # 3 × (100 + 15) = 345
