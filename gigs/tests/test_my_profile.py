import io
import json
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase, override_settings
from django.urls import reverse
from PIL import Image

from gigs.forms import MusicianEditForm, is_web_link
from gigs.models import Application, Band, BandInterest, Listing, MediaLink, Musician, Review
from gigs.tests.test_views import ViewBaseTestCase

PAGE = reverse('gigs:my_profile')
SAVE = reverse('gigs:update_profile')
DELETE = reverse('gigs:delete_account')
PUBLIC_LINK = 'https://example.com/song'


def picture(name='me.png', extra=b''):
    content = io.BytesIO()
    Image.new('RGB', (2, 2), 'red').save(content, format='PNG')
    return SimpleUploadedFile(name, content.getvalue() + extra, content_type='image/png')


class MyProfileTestCase(ViewBaseTestCase):
    def setUp(self):
        media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, media, True)
        overrides = override_settings(MEDIA_ROOT=media)
        overrides.enable()
        self.addCleanup(overrides.disable)

    def page(self, user):
        self.client.force_login(user)
        response = self.client.get(PAGE)
        self.assertEqual(response.status_code, 200)
        return response.content.decode()

    def save(self, user, **changes):
        self.client.force_login(user)
        typed = {'username': user.username, 'about': 'About', 'media_links': '[]', 'delete_media': '[]'}
        if hasattr(user, 'musician'):
            typed |= {'instruments': 'Bass', 'age': '', 'firstname': '', 'surname': ''}
        else:
            typed |= {'band_name': 'Test Band'}
        return self.client.post(SAVE, typed | changes)

    def assertRefused(self, response, field, words):
        self.assertEqual(response.status_code, 400)
        self.assertEqual(list(response.json()['errors']), [field])
        self.assertIn(words, ' '.join(response.json()['errors'][field]))


class PageTests(MyProfileTestCase):
    def test_both_kinds_see_their_values_in_the_new_look(self):
        self.musician_user.first_name, self.musician_user.last_name = 'Ada', 'Reid'
        self.musician_user.save()
        for user, values in ((self.musician_user, ('musicianuser', 'Ada', 'Reid', '21')),
                             (self.band_user, ('banduser', 'Test Band'))):
            html = self.page(user)
            self.assertNotIn('css/style.css', html)
            self.assertNotIn('aria-invalid', html)
            for value in values:
                self.assertIn(f'value="{value}"', html)
        self.assertIn('Band bio</textarea>', html)

    def test_only_the_fields_of_the_kind_are_asked(self):
        def labels(user):
            return re.findall(r'<label for="id_\w+">([^<]+)</label>', self.page(user))
        self.assertEqual(labels(self.musician_user), [
            'Username', 'First name', 'Surname', 'Instrument', 'Age', 'About you', 'Picture', 'Add a link'])
        self.assertEqual(labels(self.band_user), ['Username', 'Band or venue name', 'About the band', 'Picture'])

    def test_an_instrument_outside_the_choices_is_kept(self):
        for saved, shown in (('guitar', 'Guitar'), ('Violin', 'Violin')):
            Musician.objects.filter(pk=self.musician.pk).update(instruments=saved)
            self.assertIn(f'<option value="{shown}" selected>', self.page(User.objects.get(pk=self.musician_user.pk)))

    def test_people_see_what_others_see(self):
        Review.objects.create(reviewer=self.band_user, reviewee=self.musician_user, rating=4, comment='On time')
        html = self.page(self.musician_user)
        self.assertIn('On time', html)
        self.assertIn('4 out of 5', html)
        self.assertIn('Guitarist needed', self.page(self.band_user))

    def test_a_visitor_comes_back_after_signing_in(self):
        self.assertRedirects(self.client.get(PAGE), f'{reverse("gigs:login")}?next={PAGE}')

    def test_a_new_account_is_told_where_to_start_and_what_is_missing(self):
        kinds = {'musician': ('Start with your instrument', 'gig_listings'), 'band': ('Start with a few words', 'create_gig')}
        for kind, (start, next_step) in kinds.items():
            self.client.logout()
            response = self.client.post(reverse('gigs:signup'), {
                'user_type': kind, 'band_name': 'New Band', 'username': f'new{kind}', 'email': 'a@example.com',
                'password1': 'SecurePassword123!', 'password2': 'SecurePassword123!'}, follow=True)
            html = response.content.decode()
            self.assertIn(start, html)
            self.assertIn('No reviews yet.', html)
            details = html[html.index('id="profile-details"'):]
            self.assertIn(f'href="{reverse("gigs:" + next_step)}"', details)
            self.assertIn(f'href="{PAGE}#id_about"', details)
            self.assertIn('pfp-placeholder.png', html)
        self.assertNotIn('Start with', self.page(self.band_user))

    def test_only_web_addresses_are_links(self):
        for url in ('javascript:alert(1)', 'ftp://example.com/a', PUBLIC_LINK):
            MediaLink.objects.create(musician=self.musician, url=url)
        html = self.page(self.musician_user)
        self.assertNotIn('href="javascript', html)
        self.assertNotIn('href="ftp', html)
        self.assertEqual(html.count(f'href="{PUBLIC_LINK}"'), 2)
        self.assertEqual(len(re.findall(r'data-link-id="\d+"', html)), 3)

    def test_without_javascript_the_profile_can_be_read(self):
        html = self.page(self.musician_user)
        self.assertRegex(html, r'needs-script[^>]*>Turn on JavaScript to change your profile')
        self.assertRegex(html, r'<form[^>]*with-script[^>]*id="profile-form"')
        self.assertIn('<p class="desc">Musician bio</p>', html)

    def test_a_form_sent_before_the_script_loaded_keeps_what_was_typed(self):
        self.client.force_login(self.musician_user)
        response = self.client.post(PAGE, {'username': 'typed', 'about': 'Typed text', 'instruments': 'Drums', 'age': 'x'})
        self.assertContains(response, 'was not saved', status_code=400)
        for typed in ('value="typed"', 'Typed text</textarea>', '<option value="Drums" selected>', 'value="x"'):
            self.assertContains(response, typed, status_code=400)
        self.musician_user.refresh_from_db()
        self.assertEqual(self.musician_user.username, 'musicianuser')


class SaveTests(MyProfileTestCase):
    def test_every_value_is_there_after_a_reload(self):
        self.save(self.musician_user, username='ada', firstname='Ada', surname='Reid', age='34', instruments='Keys/Synth',
                  about='Line one\r\nLine two', media_links=json.dumps([PUBLIC_LINK]), profile_picture=picture())
        html = self.page(User.objects.get(pk=self.musician_user.pk))
        for shown in ('value="ada"', 'value="Ada"', 'value="Reid"', 'value="34"', '<option value="Keys/Synth" selected>',
                      'Line one\nLine two</textarea>', f'href="{PUBLIC_LINK}"', 'src="/media/profile_images/me'):
            self.assertIn(shown, html)

    def test_an_age_can_be_taken_out(self):
        self.assertTrue(self.save(self.musician_user, age='').json()['success'])
        self.musician.refresh_from_db()
        self.assertIsNone(self.musician.age)

    def test_line_breaks_count_as_one_character(self):
        self.assertTrue(self.save(self.band_user, about='\r\n'.join(['x'] * 250)).json()['success'])
        self.band.refresh_from_db()
        self.assertEqual(self.band.bio, '\n'.join(['x'] * 250))

    def test_each_rule_says_what_to_do(self):
        for field, value, words in (
                ('username', '', 'Enter a username.'), ('username', 'a b', 'may contain only'),
                ('username', 'banduser', 'already taken'), ('about', ' ', 'Write a few words'),
                ('about', 'x' * 501, 'This has 501 characters. Up to 500 fit.'),
                ('instruments', '', 'Choose an instrument.'), ('age', 'old', 'whole number'),
                ('age', '151', 'between 0 and 150'), ('age', '-1', 'between 0 and 150')):
            with self.subTest(field=field, value=value[:9]):
                self.assertRefused(self.save(self.musician_user, **{field: value}), field, words)

    def test_a_new_username_in_another_unicode_form_can_still_sign_in(self):
        name = 'Zo\u0065\u0308_\uff21'
        self.save(self.musician_user, username=name)
        self.client.logout()
        response = self.client.post(reverse('gigs:login'), {'username': name, 'password': 'pass123'})
        self.assertRedirects(response, reverse('gigs:dashboard'))

    def test_a_file_that_is_too_large_or_no_picture_is_refused(self):
        for file, words in ((picture(extra=b'x' * 5 * 1024 * 1024), 'Choose one of up to 5 MB'),
                            (SimpleUploadedFile('a.png', b'words', content_type='image/png'), 'cannot be read as a picture'),
                            (SimpleUploadedFile('a.png', b'', content_type='image/png'), 'empty')):
            self.assertRefused(self.save(self.band_user, profile_picture=file), 'profile_picture', words)
        self.band.refresh_from_db()
        self.assertFalse(self.band.profile_picture)

    def test_a_wrong_link_is_named(self):
        for url in ('ftp://example.com/a', 'javascript:alert(1)', 'https://nowhere'):
            self.assertRefused(self.save(self.musician_user, media_links=json.dumps([PUBLIC_LINK, url])), 'media_links', url)
        self.assertFalse(MediaLink.objects.exists())

    def test_sending_the_same_link_again_keeps_one(self):
        answers = [self.save(self.musician_user, media_links=json.dumps([PUBLIC_LINK])).json() for _ in range(2)]
        self.assertEqual(answers[0], answers[1])
        self.assertEqual(MediaLink.objects.count(), 1)

    def test_a_removed_link_can_be_added_in_the_same_save(self):
        link = MediaLink.objects.create(musician=self.musician, url=PUBLIC_LINK)
        self.save(self.musician_user, media_links=json.dumps([PUBLIC_LINK]), delete_media=json.dumps([link.pk]))
        self.assertEqual(MediaLink.objects.count(), 1)

    @override_settings(DEMO_MODE=True)
    def test_the_demo_answers_the_page_in_json(self):
        self.client.force_login(self.musician_user)
        response = self.client.post(SAVE, {'username': 'x'}, headers={'accept': 'application/json'})
        self.assertEqual((response.status_code, response.json()['error']), (403, 'demo_read_only'))


class WebLinkTests(SimpleTestCase):
    def test_only_http_and_https_count(self):
        for scheme in ('http', 'https', 'HTTPS'):
            self.assertTrue(is_web_link(f'{scheme}://example.com'))
        for address in ('', 'example.com', 'ftp://example.com', 'data:text/html,x', ' javascript:https://example.com', '//example.com'):
            self.assertFalse(is_web_link(address), address)

    def test_the_form_never_lets_another_scheme_through(self):
        for scheme in ('ftp', 'ftps', 'javascript', 'data', 'mailto', 'file', 'http+x'):
            form = MusicianEditForm({'about': 'x', 'instruments': 'Bass', 'media_links': [f'{scheme}://example.com/a']})
            self.assertEqual(list(form.errors), ['media_links'], scheme)


class DeleteAccountTests(MyProfileTestCase):
    def setUp(self):
        super().setUp()
        Application.objects.create(applicant=self.musician_user, listing=self.listing)
        Review.objects.create(reviewer=self.musician_user, reviewee=self.band_user, listing=self.listing, rating=5)
        Review.objects.create(reviewer=self.band_user, reviewee=self.musician_user, rating=5)
        BandInterest.objects.create(band=self.band, musician=self.musician, message='Hi')
        MediaLink.objects.create(musician=self.musician, url=PUBLIC_LINK)

    def question(self, user):
        return re.search(r'data-question="([^"]+)"', self.page(user)).group(1)

    def test_the_question_names_what_is_lost(self):
        for user, losses in ((self.musician_user, ('links', 'applications', 'bookmarks', 'messages', 'review')),
                             (self.band_user, ('gigs', 'applications', 'messages', 'review'))):
            question = self.question(user)
            self.assertIn('You cannot undo this.', question)
            for loss in losses:
                self.assertIn(loss, question)

    def test_a_band_takes_its_gigs_and_everything_on_them_along(self):
        self.client.force_login(self.band_user)
        self.assertEqual(self.client.post(DELETE).json(), {'success': True})
        self.assertFalse(User.objects.filter(pk=self.band_user.pk).exists())
        for model in (Band, Listing, Application, Review, BandInterest):
            self.assertFalse(model.objects.exists(), model)
        self.assertTrue(Musician.objects.filter(pk=self.musician.pk).exists())

    def test_a_musician_leaves_the_gigs_and_is_signed_out_with_a_word(self):
        self.client.force_login(self.musician_user)
        self.client.post(DELETE)
        for model in (Musician, Application, Review, BandInterest, MediaLink):
            self.assertFalse(model.objects.exists(), model)
        self.assertTrue(Listing.objects.exists())
        self.assertContains(self.client.get(reverse('gigs:home')), 'Your account was deleted.')
        self.assertNotIn('_auth_user_id', self.client.session)

    def test_a_visitor_and_a_forged_request_delete_nobody(self):
        self.assertEqual(self.client.post(DELETE).status_code, 401)
        client = self.client_class(enforce_csrf_checks=True)
        client.force_login(self.musician_user)
        self.assertEqual(client.post(DELETE).status_code, 403)
        self.assertEqual(User.objects.count(), 2)

    def test_naming_someone_else_changes_only_the_person_signed_in(self):
        self.client.force_login(self.musician_user)
        self.client.post(DELETE, {'user': self.band_user.pk, 'username': 'banduser'})
        self.assertTrue(User.objects.filter(pk=self.band_user.pk).exists())
        self.assertFalse(User.objects.filter(pk=self.musician_user.pk).exists())


class ProfileScriptTests(SimpleTestCase):
    def test_the_form_its_links_its_picture_and_deleting(self):
        node = shutil.which('node')
        if node is None:
            self.skipTest('node is not installed')
        script = Path(__file__).parent / 'js' / 'profile.test.js'
        result = subprocess.run([node, str(script)], capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
