"""„Prikladno za mene“ (P26): oznaka iz potvrđenog iskustva, samo za vlastiti nalog."""
from django.test import SimpleTestCase
from django.urls import reverse

from panel.test_base import Base
from tours.models import Tour, TourRegistration

from . import fit

PRESENT = TourRegistration.Attendance.PRESENT
EXP = {'tours': 3, 'rank': 1, 'difficulty': 'SREDNJA', 'gainM': 600, 'lengthKm': 12.0, 'durationH': 5.0}


def t(diff='SREDNJA', gain=600, km=12, h=5):
    return Tour(difficulty=diff, elevation_gain_m=gain, length_km=km, duration_h=h)


class AssessTests(SimpleTestCase):
    def test_no_experience_no_label(self):
        self.assertIsNone(fit.assess(t(), None))

    def test_zone_with_tolerance(self):
        r = fit.assess(t('LAKA', 300, 8, 3), EXP)
        self.assertEqual(r['fit'], 'ZONA')
        self.assertIn('3 ture', r['reasons'][0])
        self.assertEqual(fit.assess(t(gain=820, km=17, h=7.25), EXP)['fit'], 'ZONA')    # na granici tolerancije

    def test_challenge_reasons(self):
        r = fit.assess(t('TESKA', 1300, 18, 9), EXP)
        self.assertEqual(r['fit'], 'IZAZOV')
        self.assertEqual(r['reasons'], [
            'teža od svih dosadašnjih (najteža: Srednja)',
            'veći uspon nego dosad (1 300 m; vaš najveći 600 m)',
            'duža nego dosad (18 km; vaša najduža 12 km)',
            'traje duže nego dosad (9 h; najduže 5 h)',
        ])
        self.assertEqual(fit.assess(t(gain=821), EXP)['reasons'], ['veći uspon nego dosad (821 m; vaš najveći 600 m)'])

    def test_plural(self):
        self.assertEqual([fit._tours(n) for n in (1, 2, 4, 5, 11, 12, 21, 22, 25)],
                         ['tura', 'ture', 'ture', 'tura', 'tura', 'tura', 'tura', 'ture', 'tura'])


class TourFitApiTests(Base):
    def setUp(self):
        super().setUp()
        past = self.tour(self.A, days=-10, status=Tour.Status.DONE, difficulty=Tour.Difficulty.MEDIUM,
                         elevation_gain_m=600, length_km=12, duration_h=5)
        self.past_reg = TourRegistration.objects.create(tour=past, user=self.hiker, attendance=PRESENT)
        self.hard = self.tour(self.B, days=8, difficulty=Tour.Difficulty.HARD, elevation_gain_m=1300, length_km=18, duration_h=9)

    def get(self):
        return self.client.get(reverse('api_me:tour_fit'))

    def test_hiker_sees_own_fit_for_public_tours(self):
        self.as_(self.hiker)
        r = self.get()
        self.assertEqual(r.status_code, 200)
        d = r.json()
        self.assertEqual(d['experience']['tours'], 1)
        self.assertEqual(d['tours'][str(self.tA.pk)]['fit'], 'ZONA')
        self.assertEqual(d['tours'][str(self.hard.pk)]['fit'], 'IZAZOV')
        self.assertEqual(set(d['tours']), {str(self.tA.pk), str(self.tB.pk), str(self.hard.pk)})   # samo javne ture

    def test_only_confirmed_attendance_counts(self):
        TourRegistration.objects.filter(pk=self.past_reg.pk).update(attendance=TourRegistration.Attendance.ABSENT)
        self.as_(self.hiker)
        self.assertEqual(self.get().json(), {'experience': None, 'tours': {}})
        TourRegistration.objects.filter(pk=self.past_reg.pk).update(attendance=PRESENT)
        Tour.objects.filter(pk=self.past_reg.tour_id).update(status=Tour.Status.CANCELLED)
        self.assertIsNone(self.get().json()['experience'])

    def test_access(self):
        self.assertIn(self.get().status_code, (401, 403))
        self.as_(self.sys)
        self.assertEqual(self.get().status_code, 403)
        self.as_(self.guideA)                                   # vodič je i planinar: vlastito (prazno) iskustvo
        self.assertEqual(self.get().json(), {'experience': None, 'tours': {}})

    def test_drafts_not_included(self):
        draft = self.tour(self.A, days=6, status=Tour.Status.DRAFT)
        self.as_(self.hiker)
        self.assertNotIn(str(draft.pk), self.get().json()['tours'])
