"""Linkovi društva na mrežama (faza A): samo https:// i poznati domeni, bez trikova s adresom."""
from django.core.exceptions import ValidationError
from django.test import SimpleTestCase, TestCase
from django.urls import reverse

from accounts.models import User
from panel.forms import ClubProfileForm

from .models import Club
from .social import clean_link, links


class CleanLinkTests(SimpleTestCase):
    def ok(self, network, value, expected=None):
        self.assertEqual(clean_link(network, value), expected or value)

    def bad(self, network, value):
        with self.assertRaises(ValidationError, msg=value):
            clean_link(network, value)

    def test_empty_is_allowed(self):
        for network in ['facebook', 'instagram', 'whatsapp', 'viber', 'website']:
            self.assertEqual(clean_link(network, '   '), '')

    def test_valid_links(self):
        self.ok('facebook', 'https://www.facebook.com/pdbjelasnica')
        self.ok('facebook', 'https://facebook.com/groups/12345/')
        self.ok('facebook', 'https://www.facebook.com/profile.php?id=1000123')
        self.ok('facebook', 'https://www.facebook.com/shareholders.club')  # počinje sa "share", ali je stranica
        self.ok('instagram', 'https://www.instagram.com/pd.bjelasnica/')
        self.ok('whatsapp', 'https://whatsapp.com/channel/0029VaAbCdEfGh123')
        self.ok('viber', 'https://invite.viber.com/?g2=AQBabcdEFGH123')
        self.ok('viber', 'https://vb.me/pdbjelasnica')
        self.ok('website', 'https://pd-bjelasnica.ba/ture?x=1')

    def test_normalization(self):
        self.ok('facebook', '  HTTPS://WWW.Facebook.com/PD#o-nama  ', 'https://www.facebook.com/PD')
        self.ok('website', 'https://Primjer.BA', 'https://primjer.ba/')

    def test_only_https(self):
        for value in ['http://www.facebook.com/pd', 'javascript:alert(1)', '//www.facebook.com/pd',
                      'www.facebook.com/pd', 'data:text/html,x', 'ftp://facebook.com/pd']:
            self.bad('facebook', value)
        self.bad('website', 'http://primjer.ba')

    def test_wrong_domain_or_lookalike(self):
        for value in ['https://facebook.com.zlo.ba/pd', 'https://evilfacebook.com/pd', 'https://www.instagram.com/pd',
                      'https://facebook.com@zlo.ba/pd', 'https://user:pass@www.facebook.com/pd',
                      'https://www.facebook.com:8443/pd', 'https://www.facebook.com/', 'https://www.facebook.com',
                      'https://www.facebook.com/sharer/sharer.php?u=x', 'https://www.facebook.com/dialog/feed']:
            self.bad('facebook', value)
        self.bad('instagram', 'https://www.instagram.com/a/b')
        self.bad('whatsapp', 'https://chat.whatsapp.com/AbCdEf1234567')   # grupa, ne kanal
        self.bad('whatsapp', 'https://wa.me/38761000000')                 # broj telefona
        self.bad('viber', 'https://invite.viber.com/')
        self.bad('viber', 'https://viber.com/pd')

    def test_website_must_be_public_domain(self):
        for value in ['https://127.0.0.1/', 'https://[::1]/', 'https://localhost/', 'https://intranet/',
                      'https://pd.local/', 'https://10.0.0.5/admin', 'https://primjer.ba:444/', 'https://-x.ba/',
                      'https://primjer.123/', 'https://pd.bа/']:  # zadnji ima ćirilično "а"
            self.bad('website', value)

    def test_dangerous_characters(self):
        for value in ['https://www.facebook.com/pd"onmouseover="x', "https://www.facebook.com/pd'", 'https://www.facebook.com/p d',
                      'https://www.facebook.com/pd<script>', 'https://www.facebook.com/pd\\x', 'https://www.facebook.com/p\nd',
                      'https://www.facebook.com/' + 'a' * 200]:
            self.bad('facebook', value)


class ClubLinksTests(TestCase):
    def setUp(self):
        owner = User.objects.create_user(email='osnivac@test.ba', password='Lozinka-12345', first_name='O', last_name='S')
        self.club = Club.objects.create(name='PD Test', city='Sarajevo', status=Club.Status.APPROVED, created_by=owner,
                                        facebook_url='https://www.facebook.com/pdtest', website_url='https://pdtest.ba/')

    def test_public_profile_has_only_filled_links(self):
        d = self.client.get(reverse('api_clubs:detail', args=[self.club.pk])).json()
        self.assertEqual(d['social'], {'facebook': 'https://www.facebook.com/pdtest', 'website': 'https://pdtest.ba/'})
        self.assertEqual(links(self.club), d['social'])

    def test_form_reports_error_per_field(self):
        form = ClubProfileForm({'city': 'Sarajevo', 'instagram_url': 'http://instagram.com/x',
                                'viber_url': 'https://vb.me/pd'}, instance=self.club)
        self.assertFalse(form.is_valid())
        self.assertEqual(list(form.errors), ['instagram_url'])
