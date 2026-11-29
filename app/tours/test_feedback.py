"""Evaluacija ture nakon povratka: samo prisutni, rok, vidljivost samo društvu (bez imena)."""
import json
from datetime import timedelta

from django.test import Client
from django.urls import reverse
from django.utils import timezone

from accounts.models import User
from audit.models import AuditLog
from notifications.models import InAppNotification, Outbox
from panel.test_base import PW, Base

from .feedback import FEEDBACK_DAYS
from .models import Tour, TourFeedback, TourRegistration

PRESENT, ABSENT = TourRegistration.Attendance.PRESENT, TourRegistration.Attendance.ABSENT


class FeedbackBase(Base):
    def setUp(self):
        super().setUp()
        self.c = Client(enforce_csrf_checks=True)
        self.past(hours=5)
        TourRegistration.objects.filter(pk=self.reg.pk).update(attendance=PRESENT)

    def past(self, hours=None, days=None, **kw):
        """Pomjera turu A u prošlost (trajanje je 2 h)."""
        start = timezone.now() - (timedelta(hours=hours) if hours is not None else timedelta(days=days))
        Tour.objects.filter(pk=self.tA.pk).update(start_at=start, registration_deadline=start - timedelta(days=1),
                                                  status=kw.get('status', Tour.Status.CLOSED))

    def login(self, user):
        self.c.force_login(user)
        self.c.get(reverse('api_auth:csrf'))
        self.token = self.c.cookies['csrftoken'].value

    def rate(self, reg_pk, data, csrf=True):
        return self.c.post(reverse('api_me:feedback', args=[reg_pk]), json.dumps(data),
                           content_type='application/json', headers={'X-CSRFToken': self.token} if csrf else {})

    def history(self):
        return {h['id']: h for h in self.c.get(reverse('api_me:registrations')).json()['history']}


class HikerFeedbackTests(FeedbackBase):
    def test_present_hiker_rates_and_changes_rating(self):
        self.login(self.hiker)
        state = self.history()[self.reg.pk]['feedback']
        self.assertEqual((state['canRate'], state['rating']), (True, None))

        r = self.rate(self.reg.pk, {'rating': 4, 'comment': '  Odlična tura\u0007, malo dug spust.  '})
        self.assertEqual(r.status_code, 200, r.content)
        fb = TourFeedback.objects.get(registration=self.reg)
        self.assertEqual((fb.rating, fb.comment), (4, 'Odlična tura, malo dug spust.'))
        self.assertTrue(AuditLog.objects.filter(action='TURA_OCJENA', entity_id=self.tA.pk).exists())

        self.assertEqual(self.rate(self.reg.pk, {'rating': 5}).status_code, 200)
        self.assertEqual(TourFeedback.objects.filter(registration=self.reg).count(), 1)
        self.assertEqual(self.history()[self.reg.pk]['feedback']['rating'], 5)
        self.assertTrue(AuditLog.objects.filter(action='TURA_OCJENA_IZMJENA').exists())

    def test_invalid_values(self):
        self.login(self.hiker)
        for bad in [0, 6, '5', 4.5, True, None]:
            self.assertEqual(self.rate(self.reg.pk, {'rating': bad}).status_code, 400, bad)
        self.assertEqual(self.rate(self.reg.pk, {'rating': 3, 'comment': 'x' * 1001}).status_code, 400)
        self.assertEqual(self.rate(self.reg.pk, {'rating': 3, 'comment': ['x']}).status_code, 400)
        self.assertFalse(TourFeedback.objects.exists())

    def test_only_present_participants(self):
        self.login(self.hiker)
        for attendance, status in [(ABSENT, 'PRIJAVLJEN'), ('', 'PRIJAVLJEN'), (PRESENT, 'NA_LISTI_CEKANJA'),
                                   (PRESENT, 'ODJAVLJEN')]:
            TourRegistration.objects.filter(pk=self.reg.pk).update(attendance=attendance, status=status)
            self.assertEqual(self.rate(self.reg.pk, {'rating': 5}).status_code, 400, (attendance, status))
        self.assertIsNone(self.history()[self.reg.pk]['feedback'])
        self.assertFalse(TourFeedback.objects.exists())

    def test_window(self):
        self.login(self.hiker)
        self.past(hours=1)                                  # tura (2 h) još traje
        self.assertEqual(self.rate(self.reg.pk, {'rating': 5}).status_code, 400)
        self.past(hours=1, status=Tour.Status.DONE)         # vodič predao izvještaj: povratak
        self.assertEqual(self.rate(self.reg.pk, {'rating': 5}).status_code, 200)
        self.past(days=FEEDBACK_DAYS + 1)                   # rok istekao: ocjena ostaje, ali bez izmjene
        self.assertEqual(self.rate(self.reg.pk, {'rating': 1}).status_code, 400)
        state = self.history()[self.reg.pk]['feedback']
        self.assertEqual((state['canRate'], state['rating']), (False, 5))
        self.past(hours=5, status=Tour.Status.CANCELLED)
        self.assertEqual(self.rate(self.reg.pk, {'rating': 1}).status_code, 400)

    def test_foreign_registration_404_anonymous_403_csrf(self):
        self.login(self.guideA2)
        self.assertEqual(self.rate(self.reg.pk, {'rating': 1}).status_code, 404)
        self.assertEqual(self.rate(999999, {'rating': 1}).status_code, 404)
        self.login(self.hiker)
        self.assertEqual(self.rate(self.reg.pk, {'rating': 1}, csrf=False).status_code, 403)
        self.c.logout()
        self.assertEqual(self.rate(self.reg.pk, {'rating': 1}, csrf=False).status_code, 403)
        self.assertFalse(TourFeedback.objects.exists())


class PerceivedDifficultyTests(FeedbackBase):
    def test_optional_answer_saved_changed_and_cleared(self):
        self.login(self.hiker)
        r = self.rate(self.reg.pk, {'rating': 4, 'perceivedDifficulty': 'TEZA'})
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()['perceivedDifficulty'], 'TEZA')
        self.assertEqual(TourFeedback.objects.get(registration=self.reg).perceived_difficulty, 'TEZA')
        self.assertEqual(self.history()[self.reg.pk]['feedback']['perceivedDifficulty'], 'TEZA')
        self.assertEqual(self.rate(self.reg.pk, {'rating': 4, 'perceivedDifficulty': 'TACNA'}).status_code, 200)
        self.assertEqual(TourFeedback.objects.get(registration=self.reg).perceived_difficulty, 'TACNA')
        self.assertEqual(self.rate(self.reg.pk, {'rating': 4}).status_code, 200)            # bez odgovora
        self.assertEqual(self.history()[self.reg.pk]['feedback']['perceivedDifficulty'], None)

    def test_invalid_answer(self):
        self.login(self.hiker)
        for bad in ['teza', 'X', 3, ['TEZA'], {'a': 1}, True]:
            self.assertEqual(self.rate(self.reg.pk, {'rating': 4, 'perceivedDifficulty': bad}).status_code, 400, bad)
        self.assertFalse(TourFeedback.objects.exists())

    def test_admin_sees_counts_only(self):
        other = User.objects.create_user('o@p.ba', PW, first_name='Drugi', last_name='Planinar')
        reg2 = TourRegistration.objects.create(tour=self.tA, user=other, attendance=PRESENT)
        TourFeedback.objects.create(registration=self.reg, rating=5, perceived_difficulty='TEZA')
        TourFeedback.objects.create(registration=reg2, rating=3, perceived_difficulty='TEZA')
        self.login(self.adminA)
        fb = self.c.get(reverse('api_manage:tour', args=[self.A.pk, self.tA.pk])).json()['feedback']
        self.assertEqual({d['code']: d['count'] for d in fb['difficulty']}, {'LAKSA': 0, 'TACNA': 0, 'TEZA': 2})
        d = self.c.get(reverse('api_manage:dashboard', args=[self.A.pk])).json()['rating']
        self.assertEqual({x['code']: x['count'] for x in d['difficulty']}, {'LAKSA': 0, 'TACNA': 0, 'TEZA': 2})
        self.assertNotIn('Drugi', json.dumps(fb))


class ClubFeedbackTests(FeedbackBase):
    def setUp(self):
        super().setUp()
        self.other = User.objects.create_user('o@p.ba', PW, first_name='Drugi', last_name='Planinar')
        reg2 = TourRegistration.objects.create(tour=self.tA, user=self.other, attendance=PRESENT)
        TourFeedback.objects.create(registration=self.reg, rating=5, comment='Super vodič')
        TourFeedback.objects.create(registration=reg2, rating=3)

    def test_admin_sees_anonymous_summary(self):
        self.login(self.adminA)
        r = self.c.get(reverse('api_manage:tour', args=[self.A.pk, self.tA.pk]))
        fb = r.json()['feedback']
        self.assertEqual((fb['count'], fb['average']), (2, 4.0))
        self.assertEqual([d['count'] for d in fb['distribution']], [0, 0, 1, 0, 1])
        self.assertEqual([(c['rating'], c['text']) for c in fb['comments']], [(5, 'Super vodič')])
        body = json.dumps(fb)
        for secret in ['Planinar', 'Drugi', 'h@p.ba', 'o@p.ba']:
            self.assertNotIn(secret, body)
        self.assertNotIn('registration', fb['comments'][0])

        d = self.c.get(reverse('api_manage:dashboard', args=[self.A.pk])).json()['rating']
        self.assertEqual((d['count'], d['tours'], d['average']), (2, 1, 4.0))

    def test_not_visible_outside_club(self):
        self.login(self.adminB)
        self.assertEqual(self.c.get(reverse('api_manage:tour', args=[self.A.pk, self.tA.pk])).status_code, 404)
        self.assertEqual(self.c.get(reverse('api_manage:tour', args=[self.B.pk, self.tA.pk])).status_code, 404)
        self.login(self.hiker)
        self.assertEqual(self.c.get(reverse('api_manage:tour', args=[self.A.pk, self.tA.pk])).status_code, 404)
        detail = self.c.get(reverse('api_tours:detail', args=[self.tA.pk]))
        self.assertNotIn('Super vodič', detail.content.decode())

    def test_export_and_deletion(self):
        self.c = Client()
        self.c.force_login(self.hiker)
        data = self.c.post(reverse('api_me:export'), json.dumps({'password': PW}),
                           content_type='application/json').json()
        self.assertEqual([(o['ocjena'], o['komentar'], o['tezina']) for o in data['ocjeneTura']], [(5, 'Super vodič', None)])
        r = self.c.post(reverse('api_me:delete'), json.dumps({'password': PW, 'confirm': True}),
                        content_type='application/json')
        self.assertEqual(r.status_code, 200, r.content)
        fb = TourFeedback.objects.get(registration=self.reg)
        self.assertEqual((fb.rating, fb.comment), (5, ''))


class FeedbackInvitationTests(FeedbackBase):
    def test_report_invites_present_participants_only(self):
        self.past(hours=1)
        absent = TourRegistration.objects.create(tour=self.tA, user=self.guideA2, attendance=ABSENT)
        self.login(self.guideA)
        r = self.c.post(reverse('api_guide:report', args=[self.tA.pk]), json.dumps({'text': 'Sve u redu.'}),
                        content_type='application/json', headers={'X-CSRFToken': self.token})
        self.assertEqual(r.status_code, 201, r.content)
        self.assertTrue(Outbox.objects.filter(user=self.hiker, template='ocjena_poziv').exists())
        self.assertTrue(InAppNotification.objects.filter(user=self.hiker, template='ocjena_poziv',
                                                         url='/moje-prijave').exists())
        self.assertFalse(Outbox.objects.filter(user=absent.user, template='ocjena_poziv').exists())
        # tura je ODRŽANA: ocjena odmah, iako dvosatna tura formalno još traje
        self.login(self.hiker)
        self.assertEqual(self.rate(self.reg.pk, {'rating': 4}).status_code, 200)
