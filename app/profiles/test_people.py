"""Suučesnici i profili: spisak vide suučesnici, profil svi prijavljeni (vodič uvijek), skriven profil je anoniman."""
import json
from datetime import timedelta

from django.test import Client
from django.urls import reverse
from django.utils import timezone

from accounts.models import User
from audit.models import AuditLog
from panel.test_base import PW, Base
from clubs.models import ClubMembership
from tours.models import Tour, TourFeedback, TourGuide, TourRegistration

from . import people


class PeopleBase(Base):
    def setUp(self):
        super().setUp()
        mk = lambda e, f, l: User.objects.create_user(e, PW, first_name=f, last_name=l)  # noqa: E731
        self.mate = mk('mate@p.ba', 'Amra', 'Suučesnik')               # ista tura (tA) kao hiker
        self.stranger = mk('x@p.ba', 'Nedim', 'Stranac')               # nije na turi
        TourRegistration.objects.create(tour=self.tA, user=self.mate)
        self.c = Client()

    def as_(self, user):
        self.c.force_login(user)

    def participants(self, tour=None):
        return self.c.get(reverse('api_tours:participants', args=[(tour or self.tA).pk]))

    def profile(self, user):
        return self.c.get(reverse('api_hiker_profile', args=[user.pk]))


class ParticipantsTests(PeopleBase):
    def test_co_participant_sees_list_without_personal_data(self):
        self.as_(self.hiker)
        d = self.participants().json()
        self.assertEqual(d['count'], 2)
        self.assertEqual([(p['name'], p['me']) for p in d['participants']], [('Planinar T.', True), ('Amra S.', False)])
        body = json.dumps(d)
        for secret in ['TAJNA-DIJAGNOZA', '061 999 888', 'h@p.ba', 'mate@p.ba', 'Suučesnik', 'Mama']:
            self.assertNotIn(secret, body)

    def test_who_can_see(self):
        TourRegistration.objects.create(tour=self.tA, user=self.guideA2, status=TourRegistration.Status.WAITLIST)
        for user, code in [(self.guideA2, 200), (self.guideA, 200), (self.stranger, 404), (self.adminA, 404)]:
            self.as_(user)
            self.assertEqual(self.participants().status_code, code, user.email)
        self.c.logout()
        self.assertEqual(self.participants().status_code, 403)
        # odjavljen više ne vidi
        TourRegistration.objects.filter(user=self.mate).update(status=TourRegistration.Status.CANCELLED)
        self.as_(self.mate)
        self.assertEqual(self.participants().status_code, 404)

    def test_hidden_profile_is_anonymous(self):
        User.objects.filter(pk=self.mate.pk).update(profile_public=False)
        self.as_(self.hiker)
        other = self.participants().json()['participants'][1]
        self.assertEqual(other, {'id': None, 'name': 'Planinar', 'avatar': None, 'me': False, 'hidden': True})
        self.as_(self.mate)                       # sam sebe vidi, uz oznaku da je skriven
        me = self.participants().json()['participants'][0]
        self.assertEqual((me['me'], me['hidden'], me['name']), (True, True, 'Amra S.'))

    def test_tour_detail_flag(self):
        self.as_(self.hiker)
        self.assertTrue(self.c.get(reverse('api_tours:detail', args=[self.tA.pk])).json()['canSeeParticipants'])
        self.as_(self.stranger)
        self.assertFalse(self.c.get(reverse('api_tours:detail', args=[self.tA.pk])).json()['canSeeParticipants'])


class ProfileTests(PeopleBase):
    def test_co_participant_profile_and_history(self):
        past = timezone.now() - timedelta(days=60)
        done = self.tour(self.A, name='Prošla', start_at=past, registration_deadline=past - timedelta(days=1),
                         status=Tour.Status.DONE, region='Bjelašnica', route=[[43.7, 18.2], [43.8, 18.3]])
        TourRegistration.objects.create(tour=done, user=self.mate, attendance='PRISUSTVOVAO')
        self.as_(self.hiker)
        r = self.profile(self.mate)
        self.assertEqual(r.status_code, 200)
        d = r.json()
        self.assertEqual((d['name'], d['me'], d['stats']['tours'], d['regions']), ('Amra S.', False, 1, [{'name': 'Bjelašnica', 'count': 1}]))
        h = d['history'][0]
        self.assertEqual((h['name'], h['month'], h['start']), ('Prošla', timezone.localtime(past).strftime('%Y-%m'), [43.7, 18.2]))
        body = json.dumps(d)
        for secret in ['mate@p.ba', 'Suučesnik', 'phone', 'health', 'Tura PD A']:   # ni buduća prijava
            self.assertNotIn(secret, body)

    def test_visible_to_any_logged_in_user_unless_hidden(self):
        self.as_(self.stranger)
        self.assertEqual(self.profile(self.mate).status_code, 200)          # odluka 01.12.2026.
        self.assertEqual(self.profile(User.objects.get(pk=self.sys.pk)).status_code, 404)
        self.c.logout()
        self.assertEqual(self.profile(self.mate).status_code, 403)
        self.as_(self.hiker)
        User.objects.filter(pk=self.mate.pk).update(profile_public=False)
        self.assertEqual(self.profile(self.mate).status_code, 404)
        self.as_(self.mate)
        self.assertTrue(self.profile(self.mate).json()['hidden'])          # sam sebe uvijek vidi
        self.assertEqual(self.c.get(reverse('api_hiker_profile', args=[999999])).status_code, 404)

    def test_guide_sees_participants_profile(self):
        self.as_(self.guideA)
        self.assertEqual(self.profile(self.mate).status_code, 200)

    def test_guide_profile_always_public(self):
        User.objects.filter(pk=self.guideA.pk).update(profile_public=False)
        self.as_(self.stranger)
        d = self.profile(self.guideA).json()
        self.assertFalse(d['hidden'])
        User.objects.filter(pk=self.stranger.pk).update(is_active=False)
        self.as_(self.hiker)
        self.assertEqual(self.profile(self.stranger).status_code, 404)

    def test_person(self):
        User.objects.filter(pk=self.mate.pk).update(profile_public=False)
        mate, guide = User.objects.get(pk=self.mate.pk), User.objects.get(pk=self.guideA.pk)
        self.assertEqual(people.person(mate, self.hiker), {'id': None, 'name': 'Amra S.', 'avatar': people.avatar_of(mate)})
        self.assertEqual(people.person(mate, mate)['id'], mate.pk)                # sebe uvijek
        self.assertEqual(people.person(guide, self.stranger)['id'], guide.pk)
        self.assertIsNone(people.person(User.objects.get(pk=self.sys.pk), self.hiker)['id'])

    def test_public_name(self):
        self.assertEqual(people.public_name(User(first_name='Dževad', last_name='Planinar')), 'Dževad P.')
        self.assertEqual(people.public_name(User(first_name='Ana', last_name='')), 'Ana')


class PrivacyApiTests(PeopleBase):
    def test_toggle(self):
        self.as_(self.mate)
        self.assertEqual(self.c.get(reverse('api_me:privacy')).json(), {'profilePublic': True, 'locked': False})
        r = self.c.put(reverse('api_me:privacy'), json.dumps({'profilePublic': False}), content_type='application/json')
        self.assertEqual(r.status_code, 200)
        self.mate.refresh_from_db()
        self.assertFalse(self.mate.profile_public)
        self.assertTrue(AuditLog.objects.filter(action='PROFIL_SKRIVEN', user=self.mate).exists())
        for bad in [{'profilePublic': 'false'}, {}, {'profilePublic': 1}]:
            self.assertEqual(self.c.put(reverse('api_me:privacy'), json.dumps(bad), content_type='application/json').status_code, 400)

    def test_guide_cannot_hide(self):
        self.as_(self.guideA)
        self.assertTrue(self.c.get(reverse('api_me:privacy')).json()['locked'])
        r = self.c.put(reverse('api_me:privacy'), json.dumps({'profilePublic': False}), content_type='application/json')
        self.assertEqual(r.status_code, 400)


class PersonLinksInApiTests(PeopleBase):
    """Osoba s linkom na profil (person) na mjestima gdje se prikazuje ime."""

    def test_tour_detail_guides(self):
        self.as_(self.stranger)
        g = self.c.get(reverse('api_tours:detail', args=[self.tA.pk])).json()['guidePeople']
        self.assertEqual(g, [people.person(self.guideA, self.stranger)])
        self.assertEqual(g[0]['id'], self.guideA.pk)

    def test_club_panel_rows(self):
        User.objects.filter(pk=self.hiker.pk).update(profile_public=False)
        self.as_(self.adminA)
        d = self.c.get(reverse('api_manage:tour', args=[self.A.pk, self.tA.pk])).json()
        by_name = {r['name']: r['person'] for r in d['registrations']}
        self.assertIsNone(by_name['Planinar Test']['id'])          # skriven profil: bez linka
        self.assertEqual(by_name['Amra Suučesnik']['id'], self.mate.pk)
        guides = self.c.get(reverse('api_manage:guides', args=[self.A.pk])).json()['results']
        self.assertTrue(all(g['person']['id'] for g in guides))


class AboutTests(PeopleBase):
    def put(self, data):
        return self.c.put(reverse('api_me:about'), json.dumps(data), content_type='application/json')

    def test_save_and_validate(self):
        self.as_(self.mate)
        r = self.put({'bio': '  Volim Bjelašnicu.  ', 'city': 'Sarajevo', 'showClubs': True,
                      'social': {'instagram': 'https://www.instagram.com/amra.hikes', 'strava': 'https://www.strava.com/athletes/123',
                                 'tiktok': 'https://tiktok.com/x'}})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()['social'], {'instagram': 'https://www.instagram.com/amra.hikes',
                                              'strava': 'https://www.strava.com/athletes/123'})
        self.assertEqual(r.json()['bio'], 'Volim Bjelašnicu.')
        self.assertTrue(AuditLog.objects.filter(action='PROFIL_O_MENI', user=self.mate).exists())
        bad = self.put({'bio': 'x' * 501, 'social': {'strava': 'https://www.strava.com/routes/1', 'website': 'http://a.ba',
                                                     'facebook': 'javascript:alert(1)'}})
        self.assertEqual(bad.status_code, 400)
        self.assertEqual(set(bad.json()['errors']), {'bio', 'social.strava', 'social.website', 'social.facebook'})

    def test_profile_sections(self):
        past = timezone.now() - timedelta(days=3)
        done = self.tour(self.A, name='Vrh', start_at=past, registration_deadline=past - timedelta(days=1),
                         status=Tour.Status.DONE, terrain={'elevation': {'maxM': 2067}})
        for u in (self.mate, self.hiker):
            TourRegistration.objects.create(tour=done, user=u, attendance='PRISUSTVOVAO')
        User.objects.filter(pk=self.mate.pk).update(bio='Bio', city='Mostar')
        self.as_(self.hiker)
        d = self.profile(self.mate).json()
        self.assertEqual(d['about'], {'bio': 'Bio', 'city': 'Mostar', 'social': {}})      # bez showClubs za druge
        self.assertEqual([p['maxM'] for p in d['peaks']], [2067])
        self.assertEqual([t['name'] for t in d['together']], ['Vrh'])
        if timezone.localtime(past).year == timezone.localdate().year:
            self.assertEqual(sum(m['tours'] for m in d['yearly']['months']), 1)
        self.assertEqual(d['recent'][0]['label'], 'Vrh')

    def test_clubs_on_profile(self):
        self.as_(self.stranger)
        d = self.profile(self.guideA).json()
        self.assertEqual([(c['name'], c['roles']) for c in d['clubs']], [('PD A', ['Vodič'])])
        ClubMembership.objects.create(club=self.A, user=self.mate, status=ClubMembership.Status.APPROVED)
        self.assertEqual(self.profile(self.mate).json()['clubs'], [])          # članstva privatna dok se ne uključi
        User.objects.filter(pk=self.mate.pk).update(show_clubs=True)
        self.assertEqual([c['roles'] for c in self.profile(self.mate).json()['clubs']], [['Član']])


class GuideSectionTests(PeopleBase):
    """Sekcija vodiča i javne recenzije (P36)."""

    def done_tour(self, **kw):
        past = timezone.now() - timedelta(days=2)
        t = self.tour(self.A, name=kw.pop('name', 'Održana'), start_at=past, registration_deadline=past - timedelta(days=1),
                      status=Tour.Status.DONE, **kw)
        TourGuide.objects.create(tour=t, user=self.guideA, status=TourGuide.Status.APPROVED)
        return t

    def rate(self, t, user, rating, comment='', public=False):
        reg = TourRegistration.objects.create(tour=t, user=user, attendance='PRISUSTVOVAO')
        return TourFeedback.objects.create(registration=reg, rating=rating, comment=comment, public=public)

    def test_section_rating_threshold_and_reviews(self):
        t = self.done_tour()
        self.rate(t, self.mate, 5, 'Odličan vodič!', public=True)
        self.rate(t, self.hiker, 4, 'Privatni komentar')
        self.as_(self.stranger)
        g = self.profile(self.guideA).json()['guide']
        self.assertEqual((g['solo'], g['led'], g['clubs'][0]['name']), (False, 1, 'PD A'))
        self.assertEqual(g['rating'], {'average': None, 'count': 2, 'min': 3})        # premalo ocjena
        self.assertEqual([r['comment'] for r in g['reviews']], ['Odličan vodič!'])     # samo uz pristanak
        self.assertEqual(g['reviews'][0]['author']['name'], 'Amra S.')
        self.assertNotIn('Privatni komentar', json.dumps(g))
        self.rate(t, self.stranger, 3)
        self.assertEqual(self.profile(self.guideA).json()['guide']['rating']['average'], 4.0)
        self.assertIsNone(self.profile(self.mate).json()['guide'])                    # planinar nije vodič

    def test_hidden_author_is_anonymous(self):
        t = self.done_tour()
        self.rate(t, self.mate, 5, 'Super', public=True)
        User.objects.filter(pk=self.mate.pk).update(profile_public=False)
        self.as_(self.stranger)
        author = self.profile(self.guideA).json()['guide']['reviews'][0]['author']
        self.assertEqual(author, {'id': None, 'name': 'Planinar', 'avatar': None})

    def test_report_and_moderation(self):
        t = self.done_tour()
        fb = self.rate(t, self.mate, 1, 'Uvreda', public=True)
        self.as_(self.stranger)                                              # samo vodič čija je recenzija
        self.assertEqual(self.c.post(reverse('api_me:review_report', args=[fb.pk])).status_code, 404)
        self.as_(self.guideA)
        self.assertEqual(self.c.post(reverse('api_me:review_report', args=[fb.pk])).status_code, 200)
        self.as_(self.sys)
        d = self.c.get(reverse('api_system:reviews')).json()
        self.assertEqual([r['id'] for r in d['reported']], [fb.pk])
        r = self.c.post(reverse('api_system:review_hide', args=[fb.pk]), json.dumps({'hidden': True}), content_type='application/json')
        self.assertEqual(r.status_code, 200)
        self.assertTrue(AuditLog.objects.filter(action='RECENZIJA_SAKRIVENA').exists())
        self.as_(self.stranger)
        self.assertEqual(self.profile(self.guideA).json()['guide']['reviews'], [])
        self.as_(self.guideA)
        self.assertEqual(self.c.get(reverse('api_system:reviews')).status_code, 403)
