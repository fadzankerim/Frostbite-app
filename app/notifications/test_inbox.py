"""Zvono (obavještenja u aplikaciji): nastaje uz email, ne zavisi od postavki emaila, bez tajni,
samo vlastita obavještenja, zakazana se vide tek u svoje vrijeme."""
from datetime import timedelta

from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from accounts.models import User

from . import events, inbox
from .models import InAppNotification, NotificationPreference
from .scheduled import _once
from .services import link, notify

CTX = {'tour': 'Igman', 'club': 'PD B', 'start': '18.12.2026. u 08:00'}


@override_settings(FROSTBITE_PUBLIC_URL='https://frostbite.example')
class InboxTests(TestCase):
    def setUp(self):
        self.ana = User.objects.create_user('ana@test.ba', 'Lozinka-Za-Test-1', first_name='Ana', last_name='A')
        self.bo = User.objects.create_user('bo@test.ba', 'Lozinka-Za-Test-2', first_name='Bo', last_name='B')

    def new_tour(self, user, **kw):
        notify([user], 'nove_ture', 'nova_tura', {**CTX, 'url': link('/ture/5')}, **kw)

    def test_event_creates_inbox_item_with_relative_link(self):
        self.new_tour(self.ana)
        n = InAppNotification.objects.get(user=self.ana)
        self.assertEqual(n.title, 'Nova tura društva PD B: Igman')
        self.assertEqual(n.body, 'Nova tura „Igman“ (18.12.2026. u 08:00), PD B')
        self.assertEqual(n.url, '/ture/5')

    def test_inbox_ignores_email_preferences(self):
        NotificationPreference.objects.create(user=self.ana, category='nove_ture', mode='iskljuceno')
        self.new_tour(self.ana)
        self.assertEqual(InAppNotification.objects.filter(user=self.ana).count(), 1)

    def test_secret_never_in_inbox(self):
        events.password_reset_code(self.ana, '1234 5678', timezone.now() + timedelta(minutes=15))
        events.password_changed(self.ana)
        self.assertEqual(list(InAppNotification.objects.values_list('template', flat=True)), ['lozinka_promijenjena'])
        self.assertFalse(InAppNotification.objects.filter(title__contains='1234').exists())

    def test_scheduled_item_visible_only_from_send_time(self):
        later = timezone.now() + timedelta(hours=2)
        self.new_tour(self.ana, send_after=later)
        self.assertEqual(inbox.unread_count(self.ana), 0)
        self.assertEqual(inbox.visible(self.ana, later).count(), 1)

    def test_scheduled_once_without_email_has_no_duplicates(self):
        NotificationPreference.objects.create(user=self.ana, category='moje_ture', mode='iskljuceno')
        for _ in range(3):      # zakazivanje se pokreće svake minute
            _once('podsjetnik:9', [self.ana], 'moje_ture', 'podsjetnik', {**CTX, 'url': link('/ture/9')})
        self.assertEqual(InAppNotification.objects.filter(user=self.ana).count(), 1)

    def test_relative_url_only_inside_app(self):
        ok = {'https://frostbite.example/ture/5?x=1': '/ture/5?x=1', '/profil#obavjestenja': '/profil#obavjestenja'}
        for url, expected in ok.items():
            self.assertEqual(inbox.relative_url(url), expected)
        for url in ['https://zlo.example/ture/5', 'https://frostbite.example.zlo.ba/x', '//zlo.example',
                    '/\\zlo.example', 'javascript:alert(1)', '/a b', None, 5, '/' + 'a' * 400]:
            self.assertEqual(inbox.relative_url(url), '', url)

    def test_purge(self):
        self.new_tour(self.ana)
        self.new_tour(self.bo)
        old = timezone.now() - timedelta(days=31)
        InAppNotification.objects.filter(user=self.ana).update(read_at=old)
        self.assertEqual(inbox.purge(), 1)
        InAppNotification.objects.filter(user=self.bo).update(created_at=timezone.now() - timedelta(days=91))
        self.assertEqual(inbox.purge(), 1)


class InboxApiTests(TestCase):
    def setUp(self):
        self.ana = User.objects.create_user('ana@test.ba', 'Lozinka-Za-Test-1', first_name='Ana', last_name='A')
        self.bo = User.objects.create_user('bo@test.ba', 'Lozinka-Za-Test-2', first_name='Bo', last_name='B')
        for u in [self.ana, self.ana, self.bo]:
            notify([u], 'nove_ture', 'nova_tura', {**CTX, 'url': link('/ture/5')})
        self.c = Client()
        self.c.force_login(self.ana)

    def read(self, data):
        return self.c.post(reverse('api_me:inbox_read'), data, content_type='application/json')

    def test_lists_only_own(self):
        d = self.c.get(reverse('api_me:inbox')).json()
        self.assertEqual(d['unread'], 2)
        self.assertEqual(len(d['results']), 2)
        self.assertEqual(set(d['results'][0]), {'id', 'category', 'title', 'body', 'url', 'createdAt', 'read'})

    def test_mark_read_ignores_foreign_ids(self):
        own = list(InAppNotification.objects.filter(user=self.ana).values_list('pk', flat=True))
        foreign = InAppNotification.objects.get(user=self.bo).pk
        self.assertEqual(self.read({'ids': [own[0], foreign]}).json(), {'unread': 1})
        self.assertIsNone(InAppNotification.objects.get(pk=foreign).read_at)
        self.assertEqual(self.read({'all': True}).json(), {'unread': 0})
        self.assertEqual(InAppNotification.objects.filter(user=self.bo, read_at__isnull=True).count(), 1)

    def test_bad_payload_and_anonymous(self):
        for data in [{}, {'ids': []}, {'ids': ['1']}, {'ids': [True]}, {'ids': list(range(101))}, {'all': 'da'}, []]:
            self.assertEqual(self.read(data).status_code, 400, data)
        anon = Client()
        self.assertEqual(anon.get(reverse('api_me:inbox')).status_code, 403)
        self.assertEqual(anon.post(reverse('api_me:inbox_read'), {'all': True}, content_type='application/json').status_code, 403)
