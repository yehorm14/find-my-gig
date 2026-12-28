import datetime
import json
import re
import shutil
import subprocess
from pathlib import Path
from urllib.parse import urlencode

from django.contrib.auth.models import User
from django.db import connection
from django.test import SimpleTestCase, override_settings
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone

from gigs.models import Application, Band, BandInterest, Listing, MediaLink, Musician, Review
from gigs.tests.test_views import ViewBaseTestCase

DETAILS = re.compile(r'<article class="detail".*?</article>', re.DOTALL)
TITLE = re.compile(r'<h2 class="h2" id="(?:band|musician)-title" tabindex="-1">.*?</h2>')


class DirectoryTestCase(ViewBaseTestCase):
    def html(self, name, *args, user=None, **query):
        if user:
            self.client.force_login(user)
        return self.client.get(reverse(f'gigs:{name}', args=args), query).content.decode()

    def details(self, html):
        return DETAILS.search(html).group()

    def on_page(self, person, user=None):
        kind = 'band' if isinstance(person, Band) else 'musician'
        return self.details(self.html(f'{kind}_detail', person.id, user=user))

    def beside_list(self, person, user=None):
        kind = 'band' if isinstance(person, Band) else 'musician'
        return self.details(self.html(f'{kind}s_list', user=user, **{kind: person.id}))

    def add_musician(self, username, **fields):
        return Musician.objects.create(user=User.objects.create_user(username), **fields)

    def add_band(self, username, **fields):
        return Band.objects.create(user=User.objects.create_user(username), **{'name': username, **fields})

    def add_gig(self, days=5, **fields):
        return Listing.objects.create(**{
            'band': self.band, 'title': 'Gig', 'deadline': timezone.localdate() + datetime.timedelta(days=days),
            'is_urgent': False, 'description': 'd', 'location': 'SWG3, Glasgow', 'req_instruments': 'Bass', **fields})


class ListTests(DirectoryTestCase):
    def test_both_pages_have_the_new_look_and_a_switch_that_marks_the_current_one(self):
        for name, current in (('bands_list', 'Bands'), ('musicians_list', 'Musicians')):
            html = self.html(name)
            self.assertIn('css/site.css', html)
            self.assertNotIn('css/style.css', html)
            switch = re.search(r'<nav class="seg".*?</nav>', html, re.DOTALL).group()
            self.assertEqual(re.findall(r'<a href="([^"]+)"( aria-current="page")?>(\w+)</a>', switch), [
                (reverse('gigs:bands_list'), ' aria-current="page"' * (current == 'Bands'), 'Bands'),
                (reverse('gigs:musicians_list'), ' aria-current="page"' * (current == 'Musicians'), 'Musicians')])

    def test_rows_are_links_to_the_profiles(self):
        self.assertRegex(self.html('bands_list'), rf'<a class="row"[^>]* href="{reverse("gigs:band_detail", args=[self.band.id])}"')
        self.assertRegex(self.html('musicians_list'), rf'<a class="row"[^>]* href="{reverse("gigs:musician_detail", args=[self.musician.id])}"')

    def test_a_band_row_counts_its_open_gigs_only(self):
        self.add_band('quiet')
        self.add_gig()
        self.add_gig(days=-1)
        self.add_gig(days=0)
        rows = re.findall(r'<span>(\d+ open gigs?)</span>', self.html('bands_list'))
        self.assertEqual(rows, ['3 open gigs', '0 open gigs'])

    def test_the_address_chooses_who_is_shown_also_from_another_page_or_filter(self):
        others = [self.add_musician(f'm{number}', instruments='Bass') for number in range(25)]
        for query in ({}, {'instrument': 'Guitar'}, {'page': 1}):
            html = self.html('musicians_list', musician=others[-1].id, **query)
            self.assertIn(f'data-item-id="{others[-1].id}"', self.details(html))
            self.assertNotIn('aria-current="true"', html)
        self.assertIn(f'data-item-id="{self.musician.id}"', self.details(self.html('musicians_list')))

    def test_page_links_do_not_carry_the_chosen_one(self):
        for number in range(20):
            self.add_band(f'b{number}')
        self.assertIn('href="?page=2#bands-list"', self.html('bands_list', band=self.band.id))

    def test_someone_who_is_gone_is_said_to_be_gone(self):
        self.assertIn('This band is no longer there.', self.html('bands_list', band=99999))
        self.assertIn('This musician is no longer there.', self.html('musicians_list', musician='9' * 30))
        self.assertNotIn('no longer there', self.html('bands_list', band='abc'))

    def test_the_instrument_filter(self):
        self.add_musician('keys', instruments='Keys/Synth')
        for query, count in ({'instrument': 'Keys/Synth'}, '1 musician'), ({'instrument': 'guitar'}, '1 musician'), ({}, '2 musicians'), ({'instrument': 'Tuba'}, '0 musicians'):
            with self.subTest(query=query):
                html = self.html('musicians_list', **query)
                self.assertIn(f'<span id="musician-count" data-live>{count}</span>', html)
                self.assertEqual(html.count(' selected>'), int(bool(query)))
        self.assertIn('Nobody here plays this yet.', html)
        self.assertIn('<option selected>Tuba</option>', html)

    def test_empty_lists(self):
        User.objects.all().delete()
        self.assertIn('No bands have signed up yet.', self.html('bands_list'))
        self.assertIn('No musicians have signed up yet.', self.html('musicians_list'))

    def test_more_rows_need_no_more_queries(self):
        for name in ('bands_list', 'musicians_list'):
            with CaptureQueriesContext(connection) as few:
                self.html(name)
            for number in range(5):
                self.add_band(f'{name}-b{number}')
                self.add_musician(f'{name}-m{number}')
            with self.assertNumQueries(len(few)):
                self.html(name)


class SameProfileEverywhereTests(DirectoryTestCase):
    def test_the_list_and_the_page_show_the_same_except_for_the_title(self):
        self.band.name = '<b>Loud</b>'
        self.band.save()
        self.add_gig()
        for person in (self.band, self.musician):
            for user in (None, self.band_user, self.musician_user):
                with self.subTest(person=person, user=user):
                    beside = self.beside_list(person, user)
                    self.assertRegex(beside, TITLE)
                    self.assertNotIn('<b>Loud', beside)
                    self.assertEqual(TITLE.sub('', beside).split(), self.on_page(person).split())

    def test_the_name_is_the_heading_of_the_full_page(self):
        self.assertInHTML('<h1>Test Band</h1>', self.html('band_detail', self.band.id))
        self.assertInHTML('<h1>musicianuser</h1>', self.html('musician_detail', self.musician.id))

    def test_a_missing_profile_is_404(self):
        for name in ('band_detail', 'musician_detail'):
            self.assertEqual(self.client.get(reverse(f'gigs:{name}', args=[99999])).status_code, 404)


class ProfileTests(DirectoryTestCase):
    def test_a_band_shows_its_open_gigs_soonest_first(self):
        self.add_gig(title='Later', days=9)
        self.add_gig(title='Sooner', days=0)
        self.add_gig(title='Past', days=-1)
        self.add_gig(title='Of another band', band=self.add_band('other'))
        self.assertEqual(re.findall(r'<b>([^<]+)</b>', self.on_page(self.band)), ['Sooner', 'Later', 'Guitarist needed'])

    def test_reviews_say_the_stars_who_and_for_which_gig(self):
        Review.objects.create(reviewer=self.musician_user, reviewee=self.band_user, listing=self.listing, rating=4, comment='<i>Fine</i>')
        Review.objects.create(reviewer=self.band_user, reviewee=self.musician_user, rating=1, comment='')
        of_band, of_musician = self.on_page(self.band), self.on_page(self.musician)
        self.assertIn('<span>4 out of 5</span>', of_band)
        self.assertEqual(of_band.count('fill="currentColor"'), 4)
        self.assertIn('&lt;i&gt;Fine&lt;/i&gt;', of_band)
        self.assertIn('<small>musicianuser, Guitarist needed</small>', of_band)
        self.assertIn('<span>1 out of 5</span>', of_musician)
        self.assertIn('<small>Test Band</small>', of_musician)
        self.assertNotIn('<p></p>', of_musician)

    def test_empty_profiles_say_so_and_show_nothing_broken(self):
        band = self.on_page(self.add_band('empty'))
        for words in ('has not written about itself yet', 'No open gigs right now.', 'No reviews yet.'):
            self.assertIn(words, band)
        musician = self.on_page(self.add_musician('new'))
        for words in ('has not written about themselves yet', 'No reviews yet.'):
            self.assertIn(words, musician)
        for details in (band, musician):
            self.assertNotRegex(details, r'<img|class="by"|<dl>|Listen and watch|None')

    def test_a_picture_has_words(self):
        self.band.profile_picture = 'profile_images/band.jpg'
        self.band.save()
        self.assertRegex(self.on_page(self.band), r'<img class="face" src="[^"]*band\.jpg"[^>]* alt="Picture of Test Band">')

    def test_media_links_open_safely(self):
        self.musician.media_link = 'https://first.example/'
        self.musician.save()
        for url in ('HTTPS://two.example/?a=1&b="><script>', 'javascript:alert(1)', 'data:text/html,x', 'ftp://files.example/'):
            MediaLink.objects.create(musician=self.musician, url=url)
        links = re.findall(r'<li><a class="link" href="([^"]*)" target="_blank" rel="noopener noreferrer nofollow">', self.on_page(self.musician))
        self.assertEqual(links, ['https://first.example/', 'HTTPS://two.example/?a=1&amp;b=&quot;&gt;&lt;script&gt;'])

    def test_your_own_profile_says_so(self):
        for person, user in ((self.band, self.band_user), (self.musician, self.musician_user)):
            self.assertIn('This is your profile.', self.on_page(person, user))
        self.assertNotIn('This is your profile.', self.on_page(self.band))


class WayBackTests(DirectoryTestCase):
    def test_signing_in_leads_back_to_the_list_the_open_profile_or_the_page(self):
        self.band_user.set_password('Password123!')
        self.band_user.save()
        login = reverse('gigs:login')
        bands, musicians = reverse('gigs:bands_list'), reverse('gigs:musicians_list')
        for page in (bands, f'{bands}?band={self.band.id}', reverse('gigs:band_detail', args=[self.band.id]),
                     f'{musicians}?instrument=Guitar', f'{musicians}?instrument=Guitar&musician={self.musician.id}',
                     reverse('gigs:musician_detail', args=[self.musician.id])):
            with self.subTest(page=page):
                self.assertContains(self.client.get(page), f'<a href="{login}?{urlencode({"next": page})}">Sign in</a>', html=True)
                signed_in = self.client.post(login, {'username': self.band_user.username, 'password': 'Password123!', 'next': page})
                self.assertRedirects(signed_in, page)
                self.assertEqual('id="reach-out-form"' in self.client.get(page).content.decode(), page.startswith(musicians))
                self.client.logout()


class ReachOutTests(DirectoryTestCase):
    def send(self, message='Hello', musician=None):
        return self.client.post(reverse('gigs:send_interest', args=[(musician or self.musician).id]),
                                json.dumps({'message': message}), content_type='application/json')

    def test_a_message_that_is_not_text_is_refused_like_an_empty_one(self):
        self.client.force_login(self.band_user)
        for message in (None, 5, 0, True, ['Hello'], {'text': 'Hello'}, '', '  '):
            with self.subTest(message=message):
                response = self.send(message)
                self.assertEqual((response.status_code, response.json()['error']), (400, 'Message cannot be empty.'))
        self.assertFalse(BandInterest.objects.exists())

    def test_a_band_gets_the_form_and_everyone_else_is_told_who_may(self):
        form, only_bands = 'id="reach-out-form"', 'Only bands can reach out to musicians.'
        visitor = self.on_page(self.musician)
        self.assertIn(f'href="{reverse("gigs:login")}?next={reverse("gigs:musician_detail", args=[self.musician.id])}"', visitor)
        other = self.add_musician('other')
        for details, has_form, is_told in (
                (visitor, False, True), (self.on_page(self.musician, other.user), False, True),
                (self.on_page(self.musician, User.objects.create_superuser('admin')), False, True),
                (self.on_page(self.musician, self.musician_user), False, False),
                (self.on_page(self.musician, self.band_user), True, False)):
            self.assertEqual((form in details, only_bands in details), (has_form, is_told))
            self.assertEqual('Turn on JavaScript to reach out.' in details, has_form)

    def test_one_message_is_sent_and_a_second_is_refused_in_words(self):
        self.client.force_login(self.band_user)
        self.assertTrue(self.send().json()['success'])
        for details in (self.on_page(self.musician), self.beside_list(self.musician)):
            self.assertIn('You have reached out to this musician.', details)
            self.assertNotIn('reach-out-form', details)
        answer = self.send('Again')
        self.assertEqual((answer.status_code, answer.json()['error']), (400, 'You have already reached out to this musician.'))
        self.assertEqual(BandInterest.objects.get().message, 'Hello')

    def test_other_bands_and_other_musicians_do_not_count(self):
        self.client.force_login(self.band_user)
        self.send()
        self.assertTrue(self.send(musician=self.add_musician('other')).json()['success'])
        self.client.force_login(self.add_band('second').user)
        self.assertIn('reach-out-form', self.on_page(self.musician))
        self.assertTrue(self.send().json()['success'])

    def test_the_band_is_locked_before_looking_for_an_earlier_message(self):
        self.client.force_login(self.band_user)
        with CaptureQueriesContext(connection) as queries:
            self.send()
        kinds = [query['sql'].split()[0] for query in queries if re.search('gigs_band', query['sql']) and 'SELECT "gigs_band"."id"' not in query['sql']]
        self.assertEqual(kinds, ['UPDATE', 'SELECT', 'INSERT'])

    @override_settings(DEMO_MODE=True)
    def test_the_demo_answers_with_the_friendly_message(self):
        details = self.on_page(self.musician, self.band_user)
        address = re.search(r'id="reach-out-send" data-url="([^"]+)"', details).group(1)
        answer = self.client.post(address, '{"message": "Hi"}', content_type='application/json')
        self.assertEqual(answer.status_code, 403)
        self.assertIn('read-only demo', answer.json()['message'])


class MusicianReviewFormTests(DirectoryTestCase):
    def setUp(self):
        Application.objects.create(applicant=self.musician_user, listing=self.listing, status=Application.ACCEPTED)
        self.client.force_login(self.band_user)
        self.address = reverse('gigs:submit_musician_review', args=[self.musician.id])

    def test_it_is_offered_until_the_review_is_written(self):
        self.assertIn(self.address, self.on_page(self.musician))
        self.client.post(self.address, {'rating': '4', 'feedback': 'Solid'})
        details = self.on_page(self.musician)
        self.assertNotIn(self.address, details)
        self.assertIn('You reviewed this musician.', details)

    def test_each_error_is_next_to_its_field_and_what_was_written_is_kept(self):
        html = self.client.get(self.address).content.decode()
        self.assertIn('css/site.css', html)
        self.assertNotIn('aria-invalid', html)
        for sent, wrong in (({'rating': '', 'feedback': '</textarea>'}, ['rating']), ({'rating': '4', 'feedback': ''}, ['comment']),
                            ({}, ['rating', 'comment'])):
            with self.subTest(sent=sent):
                response = self.client.post(self.address, sent)
                html = response.content.decode()
                self.assertEqual(response.status_code, 400)
                self.assertEqual(re.findall(r'<p class="err" id="(\w+)-error">', html), wrong)
                self.assertEqual(html.count('</textarea>'), 1)
                self.assertEqual('<option value="4" selected>' in html, sent.get('rating') == '4')


class DirectoryJsTests(SimpleTestCase):
    def run_script(self, name):
        node = shutil.which('node')
        if node is None:
            self.skipTest('node is not installed')
        script = Path(__file__).parent / 'js' / name
        result = subprocess.run([node, str(script)], capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_the_lists_the_panel_and_the_sheet(self):
        self.run_script('directory.test.js')

    def test_reaching_out(self):
        self.run_script('reach_out.test.js')
