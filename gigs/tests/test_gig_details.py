import datetime
import re
import shutil
import subprocess
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit

from django.contrib.auth.models import User
from django.test import SimpleTestCase, override_settings
from django.urls import reverse

from gigs.gig_filters import describe_applicants, describe_closing_day
from gigs.models import Application, Band, Musician, Review
from gigs.tests.test_gig_filters import GigFilterTestCase

DETAILS = re.compile(r'<article class="detail".*?</article>', re.DOTALL)
TITLE = re.compile(r'<h2 class="h2" id="gig-title" tabindex="-1">.*?</h2>')


class WordsTests(SimpleTestCase):
    def test_who_applied(self):
        for count, includes_you, words in (
                (0, False, 'Nobody yet'), (1, False, '1 musician'), (5, False, '5 musicians'),
                (1, True, 'Just you'), (2, True, 'You and 1 other'), (6, True, 'You and 5 others')):
            with self.subTest(count=count, includes_you=includes_you):
                self.assertEqual(describe_applicants(count, includes_you), words)

    def test_the_closing_day_has_a_year_only_when_it_is_far_away(self):
        today = datetime.date(2026, 12, 28)
        for days, words in ((0, 'Mon 28 December'), (364, 'Mon 27 December'), (365, 'Tue 28 December 2027'),
                            (-1, 'Sun 27 December'), (-365, 'Sun 28 December 2025')):
            with self.subTest(days=days):
                self.assertEqual(describe_closing_day(today + datetime.timedelta(days=days), today), words)


class DetailsTestCase(GigFilterTestCase):
    def gig_page(self, gig, user=None):
        if user:
            self.client.force_login(user)
        return self.client.get(reverse('gigs:gig_detail', args=[gig.id])).content.decode()

    def on_page(self, gig, user=None):
        return DETAILS.search(self.gig_page(gig, user)).group()

    def beside_list(self, gig, user=None):
        if user:
            self.client.force_login(user)
        return DETAILS.search(self.open_page(gig=gig.id).content.decode()).group()

    def apply(self, gig, status=Application.PENDING):
        return Application.objects.create(applicant=self.musician_user, listing=gig, status=status)


class SameDetailsEverywhereTests(DetailsTestCase):
    def test_the_list_and_the_page_show_the_same_except_for_the_title(self):
        gig = self.add_gig(title='<b>Loud</b>', description='One\n<script>', location='SWG3, Glasgow', is_urgent=True)
        self.apply(gig)
        for user in (None, self.band_user, self.musician_user):
            with self.subTest(user=user):
                beside = self.beside_list(gig, user)
                self.assertIn('&lt;b&gt;Loud&lt;/b&gt;', TITLE.search(beside).group())
                self.assertEqual(TITLE.sub('', beside).split(), self.on_page(gig).split())

    def test_the_page_has_the_title_as_its_heading(self):
        html = self.gig_page(self.add_gig(title='Drummer'))
        self.assertInHTML('<h1>Drummer</h1>', html)
        self.assertIn('css/site.css', html)
        self.assertNotIn('css/style.css', html)

    def test_the_facts(self):
        gig = self.add_gig(req_instruments='Bass', location='SWG3, Glasgow', description='Two sets')
        details = self.on_page(gig)
        for text in ('Bass', 'SWG3, Glasgow', 'Apply by', 'Nobody yet', 'Two sets',
                     f'href="{reverse("gigs:band_detail", args=[self.band.id])}"'):
            self.assertIn(text, details)


class ChosenGigTests(DetailsTestCase):
    def shown(self, **query):
        html = self.open_page(**query).content.decode()
        details = re.search(r'<article class="detail" data-item-id="(\d+)"', html)
        marked = re.findall(r'id="row-(\d+)"[^>]*aria-current="true"', html)
        return int(details.group(1)) if details else None, [int(number) for number in marked]

    def setUp(self):
        self.later = self.add_gig(deadline=self.today + datetime.timedelta(days=9))
        self.sooner = self.add_gig(deadline=self.today + datetime.timedelta(days=2), req_instruments='Drums')

    def test_the_first_gig_is_shown_when_none_is_chosen(self):
        self.assertEqual(self.shown(), (self.sooner.id, [self.sooner.id]))

    def test_the_address_chooses_a_gig(self):
        self.assertEqual(self.shown(gig=self.later.id), (self.later.id, [self.later.id]))

    def test_a_chosen_gig_outside_the_list_is_shown_all_the_same(self):
        closed = self.add_gig(deadline=self.today - datetime.timedelta(days=1))
        self.assertEqual(self.shown(gig=closed.id), (closed.id, []))
        self.assertEqual(self.shown(gig=self.later.id, instrument='Drums'), (self.later.id, []))

    def test_unusable_values_count_as_not_given(self):
        for text in ('', 'abc', '-1', '1.5', '٣x', '9' * 30, '9' * 5000):
            with self.subTest(text=text[:40]):
                self.assertEqual(self.shown(gig=text)[0], self.sooner.id)

    def test_a_gig_that_is_gone_is_said_to_be_gone(self):
        self.assertContains(self.open_page(gig='999999'), 'This gig is no longer there.')
        self.assertNotContains(self.open_page(), 'This gig is no longer there.')

    def test_an_empty_list_shows_no_gig(self):
        self.assertEqual(self.shown(instrument='Vocals'), (None, []))

    def test_page_links_do_not_carry_the_chosen_gig(self):
        for _ in range(21):
            self.add_gig()
        response = self.open_page(gig=self.later.id, urgent='0')
        self.assertContains(response, 'href="?urgent=0&amp;page=2#gigs-list"')

    def test_the_front_page_can_have_a_chosen_gig_too(self):
        response = self.client.get(reverse('gigs:home'), {'gig': self.later.id})
        self.assertEqual(response.context['chosen_gig'], self.later)


class ButtonTests(DetailsTestCase):
    def actions(self, details):
        return re.findall(r'data-gig-action="(\w+)"', details)

    def test_a_musician_can_apply_and_save(self):
        gig = self.add_gig()
        self.assertEqual(self.actions(self.on_page(gig, self.musician_user)), ['apply', 'save'])
        self.apply(gig)
        self.musician_user.saved_gigs.add(gig)
        details = self.on_page(gig)
        self.assertEqual(self.actions(details), ['withdraw', 'unsave'])
        self.assertIn('Just you', details)

    def test_every_button_names_the_address_it_calls(self):
        gig = self.add_gig()
        self.client.force_login(self.musician_user)
        for action, name in (('apply', 'apply_gig'), ('save', 'save_gig'), ('withdraw', 'withdraw_gig'), ('unsave', 'unsave_gig')):
            with self.subTest(action=action):
                address = reverse(f'gigs:{name}', args=[gig.id])
                self.assertRegex(self.on_page(gig), rf'data-gig-action="{action}" data-url="{address}"')
                self.assertTrue(self.client.post(address).json()['success'])

    def test_a_visitor_is_sent_to_sign_in_and_back_to_the_same_gig(self):
        gig = self.add_gig()
        self.musician_user.set_password('pass123')
        self.musician_user.save()
        for details in (self.on_page(gig), self.beside_list(gig)):
            self.assertEqual(self.actions(details), [])
            link = re.search(r'<a class="btn" href="([^"]+)">Apply</a>', details).group(1)
            self.assertEqual(urlsplit(link).path, reverse('gigs:login'))
            back = parse_qs(urlsplit(link).query)['next']
            self.assertEqual(back, [reverse('gigs:gig_detail', args=[gig.id])])
        self.assertRedirects(self.client.post(link, {'username': 'musician', 'password': 'pass123', 'next': back[0]}), back[0])

    def test_a_band_sees_no_apply_button(self):
        gig = self.add_gig()
        other = User.objects.create_user('other')
        Band.objects.create(user=other, name='Other')
        for user, own in ((self.band_user, True), (other, False)):
            for details in (self.on_page(gig, user), self.beside_list(gig, user)):
                with self.subTest(user=user):
                    self.assertNotRegex(details, r'>\s*(Apply|Save)\s*<')
                    self.assertEqual(self.actions(details), [])
                    self.assertEqual('You posted this gig.' in details, own)

    def test_nobody_applies_to_their_own_gig(self):
        gig = self.add_gig()
        Musician.objects.create(user=self.band_user)
        self.assertEqual(self.actions(self.on_page(gig, User.objects.get(pk=self.band_user.pk))), [])

    def test_a_closed_gig_cannot_be_applied_to_but_withdrawn_from(self):
        gig = self.add_gig(deadline=self.today - datetime.timedelta(days=1))
        visitor = self.on_page(gig)
        self.assertNotIn('>Apply<', visitor)
        self.assertIn('Applications have closed.', visitor)
        self.assertEqual(self.actions(self.on_page(gig, self.musician_user)), ['save'])
        self.apply(gig)
        self.assertEqual(self.actions(self.on_page(gig)), ['withdraw', 'save'])


class ReviewButtonTests(DetailsTestCase):
    def test_only_an_accepted_musician_is_asked_for_one_review(self):
        gig = self.add_gig()
        address = reverse('gigs:submit_review', args=[gig.id])
        self.assertNotIn(address, self.on_page(gig))
        application = self.apply(gig)
        for status, offered in ((Application.PENDING, False), (Application.DECLINED, False), (Application.ACCEPTED, True)):
            application.status = status
            application.save()
            with self.subTest(status=status):
                self.assertEqual(address in self.on_page(gig, self.musician_user), offered)
                self.assertEqual(address in self.beside_list(gig), offered)
        Review.objects.create(reviewer=self.musician_user, reviewee=self.band_user, listing=gig, rating=5, comment='x')
        details = self.on_page(gig)
        self.assertNotIn(address, details)
        self.assertIn('You reviewed this gig.', details)


class ReviewFormTests(DetailsTestCase):
    def setUp(self):
        self.gig = self.add_gig()
        self.apply(self.gig, Application.ACCEPTED)
        self.client.force_login(self.musician_user)
        self.address = reverse('gigs:submit_review', args=[self.gig.id])

    def field(self, html, name):
        return re.search(rf'<(?:select|textarea)[^>]*name="{name}"[^>]*>', html).group()

    def test_it_has_the_new_look_and_no_errors_at_first(self):
        html = self.client.get(self.address).content.decode()
        self.assertIn('css/site.css', html)
        self.assertNotIn('aria-invalid', html)
        self.assertNotIn('class="err"', html)
        self.assertIn('aria-describedby="rating-hint"', self.field(html, 'rating'))

    def test_each_error_is_next_to_its_field_and_the_first_wrong_field_has_the_focus(self):
        cases = ({'rating': '', 'comment': ''}, ['rating', 'comment']), \
            ({'rating': '9', 'comment': 'Fine'}, ['rating']), \
            ({'rating': '4', 'comment': 'x' * 1001}, ['comment'])
        for sent, wrong in cases:
            with self.subTest(wrong=wrong):
                response = self.client.post(self.address, sent)
                self.assertEqual(response.status_code, 400)
                html = response.content.decode()
                for name in ('rating', 'comment'):
                    field = self.field(html, name)
                    self.assertEqual('aria-invalid="true"' in field, name in wrong)
                    self.assertEqual(f'aria-describedby="{name}-error"' in field, name in wrong)
                    self.assertEqual(f'id="{name}-error"' in html, name in wrong)
                    self.assertEqual(' autofocus' in field, name == wrong[0])

    def test_what_was_written_is_kept_and_escaped(self):
        html = self.client.post(self.address, {'rating': '', 'comment': '</textarea><b>'}).content.decode()
        self.assertIn('&lt;/textarea&gt;&lt;b&gt;', html)

    def test_a_sent_review_is_confirmed_on_the_gig_page(self):
        response = self.client.post(self.address, {'rating': '4', 'comment': 'Solid'}, follow=True)
        self.assertRedirects(response, reverse('gigs:gig_detail', args=[self.gig.id]))
        self.assertContains(response, '<p class="status-success">Your review has been successfully published!</p>', html=True)


@override_settings(GOOGLE_MAPS_FRONTEND_KEY='test-key')
class MapTests(DetailsTestCase):
    def test_the_map_needs_a_key_and_coordinates(self):
        placed = self.add_gig(latitude=0.0, longitude=-4.25)
        unplaced = self.add_gig()
        half_placed = [self.add_gig(latitude=1.0), self.add_gig(longitude=1.0)]
        for show in (self.on_page, self.beside_list):
            self.assertRegex(show(placed), r'<div class="gig-mini-map"[^>]*data-lat="0.0"[^>]*data-lng="-4.25"[^>]*hidden>')
            for no_map in (unplaced, *half_placed):
                self.assertNotRegex(show(no_map), 'gig-map|gig-mini-map|Show map')
            with self.settings(GOOGLE_MAPS_FRONTEND_KEY=None):
                self.assertNotRegex(show(placed), 'gig-map|gig-mini-map|Show map')

    def test_the_full_page_loads_the_script_by_itself_only_when_there_is_a_map(self):
        gig = self.add_gig(latitude=1.0, longitude=2.0)
        page = self.gig_page(gig)
        self.assertEqual(self.google_scripts(page), ['https://maps.googleapis.com/maps/api/js?key=test-key&amp;callback=initMap'])
        self.assertNotIn('data-show-map', page)
        self.assertNotIn('data-waits', page)
        for no_map in (self.add_gig(), self.add_gig(latitude=1.0), self.add_gig(longitude=1.0)):
            self.assertNotIn('maps.googleapis.com', self.gig_page(no_map))
        with self.settings(GOOGLE_MAPS_FRONTEND_KEY=None):
            self.assertNotIn('maps.googleapis.com', self.gig_page(gig))

    def test_the_list_page_never_loads_the_script_by_itself(self):
        gig = self.add_gig(latitude=1.0, longitude=2.0)
        for chosen in ({}, {'gig': gig.pk}):
            page = self.open_page(**chosen).content.decode()
            self.assertEqual(self.google_scripts(page), [])
            self.assertEqual(page.count('maps.googleapis.com'), 1)
            self.assertRegex(page, r'<button[^>]*data-show-map="https://maps.googleapis.com/maps/api/js\?key=test-key&amp;callback=initMap"[^>]*>Show map</button>')
            self.assertRegex(page, r'<div class="gig-mini-map"[^>]* data-waits[^>]* hidden>')

    def google_scripts(self, page):
        return re.findall(r'<(?:script|link)[^>]*(?:src|href)="([^"]*google[^"]*)"', page)


class WayBackTests(DetailsTestCase):
    def setUp(self):
        super().setUp()
        self.gig = self.add_gig()
        self.page = reverse('gigs:gig_detail', args=[self.gig.id])
        self.list_with_gig = f"{reverse('gigs:gig_listings')}?instrument=Guitar&gig={self.gig.id}"

    def sign_in_links(self, address):
        html = self.client.get(address).content.decode()
        links = re.findall(r'href="(/login/[^"]*)"[^>]*>', html)
        return [parse_qs(urlsplit(link).query)['next'][0] for link in links]

    def test_apply_save_and_the_menu_lead_back_to_the_same_gig(self):
        self.assertEqual(self.sign_in_links(self.page), [self.page] * 3)
        self.assertEqual(self.sign_in_links(self.list_with_gig), [self.list_with_gig, self.page, self.page])

    def test_the_way_back_survives_a_wrong_password_and_a_look_at_sign_up(self):
        login = reverse('gigs:login')
        for back in (self.page, self.list_with_gig):
            with self.subTest(back=back):
                sign_up = self.client.get(reverse('gigs:signup'), {'next': back})
                self.assertIn(f'{login}?{urlencode({"next": back})}', sign_up.content.decode())
                wrong = self.client.post(login, {'username': 'nobody', 'password': 'wrong', 'next': back})
                self.assertEqual(wrong.context['next'], back)
                self.musician_user.set_password('Password123!')
                self.musician_user.save()
                right = self.client.post(login, {'username': self.musician_user.username, 'password': 'Password123!', 'next': back})
                self.assertRedirects(right, back)
                self.assertIn(f'data-item-id="{self.gig.id}"', self.client.get(back).content.decode())
                self.client.logout()


class DemoTests(DetailsTestCase):
    @override_settings(DEMO_MODE=True)
    def test_every_button_gets_the_friendly_message(self):
        details = self.on_page(self.add_gig(), self.musician_user)
        for address in re.findall(r'data-url="([^"]+)"', details):
            answer = self.client.post(address, content_type='application/json')
            self.assertEqual(answer.status_code, 403)
            self.assertIn('read-only demo', answer.json()['message'])


class GigDetailsJsTests(SimpleTestCase):
    def run_script(self, name):
        node = shutil.which('node')
        if node is None:
            self.skipTest('node is not installed')
        script = Path(__file__).parent / 'js' / name
        result = subprocess.run([node, str(script)], capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_the_panel_and_the_sheet(self):
        self.run_script('gig_details.test.js')

    def test_the_full_page_the_map_and_the_review_form(self):
        self.run_script('gig_page.test.js')
