import re
import shutil
import subprocess
from pathlib import Path

from django.contrib.auth.models import User
from django.contrib.messages import constants
from django.contrib.messages.storage.base import Message
from django.contrib.staticfiles import finders
from django.template.loader import render_to_string
from django.test import RequestFactory, SimpleTestCase, TestCase, override_settings
from django.urls import reverse

from gigs.models import Band, Musician

MENU_ENTRY = re.compile(r'<a href="([^"]+)"( aria-current="page")?>([^<]+)</a>')


class LayoutBase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.musician = User.objects.create_user('musician_1')
        Musician.objects.create(user=cls.musician)
        cls.band = User.objects.create_user('band_user_1')
        Band.objects.create(user=cls.band, name='Demo Band')
        cls.no_profile = User.objects.create_user('no_profile')
        cls.admin = User.objects.create_superuser('admin')

    def moved_page(self, user=None, path=None):
        """The read-only page, the first page in the new layout, as the server answers it."""
        if user:
            self.client.force_login(user)
        with override_settings(DEMO_MODE=True):
            response = self.client.post(path or reverse('gigs:password_reset'))
        self.assertEqual(response.status_code, 403)
        return response.content.decode()

    def menu(self, html):
        return html[html.index('<dialog'):html.index('</dialog>')]

    def entries(self, html):
        return [label for _, _, label in MENU_ENTRY.findall(self.menu(html))]

    def current(self, html):
        return [label for _, current, label in MENU_ENTRY.findall(self.menu(html)) if current]


class MenuEntryTests(LayoutBase):
    def test_visitor(self):
        html = self.moved_page()
        self.assertEqual(self.entries(html), ['Gigs', 'Bands', 'Musicians', 'Sign in', 'Sign up'])
        self.assertNotIn('Sign out', html)

    def test_musician(self):
        html = self.moved_page(self.musician)
        self.assertEqual(self.entries(html), [
            'Gigs', 'Bands', 'Musicians', 'Dashboard', 'Applications', 'Bookmarks', 'Inbox', 'Profile'])
        self.assertIn('Sign out', self.menu(html))

    def test_band(self):
        html = self.moved_page(self.band)
        self.assertEqual(self.entries(html), [
            'Gigs', 'Bands', 'Musicians', 'Post a gig', 'Dashboard', 'My gigs', 'Reach-outs', 'Profile'])
        self.assertIn('Sign out', self.menu(html))

    def test_account_without_a_profile(self):
        html = self.moved_page(self.no_profile)
        self.assertEqual(self.entries(html), ['Gigs', 'Bands', 'Musicians'])
        self.assertIn('Sign out', self.menu(html))

    def test_admin(self):
        html = self.moved_page(self.admin)
        self.assertEqual(self.entries(html), ['Gigs', 'Bands', 'Musicians', 'Admin'])
        self.assertIn('Sign out', self.menu(html))

    def test_admin_with_a_profile_keeps_the_profile_entries(self):
        Band.objects.create(user=self.admin, name='Staff Band')
        entries = self.entries(self.moved_page(User.objects.get(pk=self.admin.pk)))
        self.assertIn('My gigs', entries)
        self.assertEqual(entries[-1], 'Admin')

    def test_every_entry_opens_a_page(self):
        for user in (None, self.musician, self.band, self.admin):
            self.client.logout()
            for path, _, label in MENU_ENTRY.findall(self.menu(self.moved_page(user))):
                with self.subTest(user=user, label=label):
                    self.assertEqual(self.client.get(path).status_code, 200)


class CurrentPageTests(LayoutBase):
    def test_every_entry_is_marked_on_its_own_page_only(self):
        for user in (self.musician, self.band):
            for path, _, label in MENU_ENTRY.findall(self.menu(self.moved_page(user))):
                request = RequestFactory().get(path, {'page': '2'})
                request.user = user
                with self.subTest(user=user, label=label):
                    self.assertEqual(self.current(render_to_string('gigs/layout.html', request=request)), [label])

    def test_a_real_page_marks_its_entry(self):
        self.assertEqual(self.current(self.moved_page(path=reverse('gigs:login'))), ['Sign in'])

    def test_a_page_outside_the_menu_marks_nothing(self):
        self.assertEqual(self.current(self.moved_page()), [])


class SignOutTests(LayoutBase):
    def test_sign_out_is_a_post_form_with_a_csrf_token(self):
        menu = self.menu(self.moved_page(self.musician))
        form = menu[menu.index('<form'):menu.index('</form>')]
        self.assertIn('method="post"', form)
        self.assertIn(f'action="{reverse("gigs:logout")}"', form)
        self.assertIn('name="csrfmiddlewaretoken"', form)

    def test_the_form_signs_out_and_a_forged_one_does_not(self):
        client = self.client_class(enforce_csrf_checks=True)
        client.force_login(self.musician)
        token = client.get(reverse('gigs:my_profile')).cookies['csrftoken'].value
        self.assertEqual(client.post(reverse('gigs:logout')).status_code, 403)
        self.assertIn('_auth_user_id', client.session)
        client.post(reverse('gigs:logout'), {'csrfmiddlewaretoken': token})
        self.assertNotIn('_auth_user_id', client.session)


class WithoutJavaScriptTests(LayoutBase):
    def test_the_browser_itself_can_open_and_close_the_menu(self):
        html = self.moved_page()
        self.assertRegex(html, r'<button[^>]*popovertarget="menu"[^>]*aria-label="Menu"')
        self.assertRegex(self.menu(html), r'^<dialog[^>]*id="menu"[^>]*\spopover')
        self.assertRegex(self.menu(html), r'<button[^>]*popovertarget="menu"[^>]*popovertargetaction="hide"')

    def test_no_script_is_inline(self):
        html = self.moved_page(self.musician)
        self.assertNotIn('javascript:', html)
        self.assertNotRegex(html, r'<script(?![^>]*\ssrc=)')


class ReloadOnReturnTests(LayoutBase):
    def test_an_ordinary_page_asks_to_be_loaded_again(self):
        request = RequestFactory().get('/')
        request.user = self.musician
        self.assertRegex(render_to_string('gigs/layout.html', request=request), r'<body[^>]* data-reload-on-return')

    def test_an_answer_to_a_form_does_not(self):
        self.assertNotIn('data-reload-on-return', self.moved_page())


class DemoBannerTests(LayoutBase):
    def test_visitors_can_start_as_either_role(self):
        html = self.moved_page()
        self.assertIn('sample data', html)
        for role, label in (('musician', 'Try as musician'), ('band', 'Try as band')):
            path = reverse('gigs:demo_start', args=[role])
            self.assertRegex(html, rf'<form method="post" action="{path}"><input type="hidden" name="csrfmiddlewaretoken"[^>]*><button[^>]*>{label}</button></form>')

    def test_signed_in_people_only_read_the_banner(self):
        html = self.moved_page(self.musician)
        self.assertIn('id="demo-banner"', html)
        self.assertNotIn('Try as', html)

    def test_no_banner_outside_the_demo(self):
        request = RequestFactory().get('/')
        request.user = self.musician
        self.assertNotIn('demo-banner', render_to_string('gigs/layout.html', request=request))


class StatusMessageTests(SimpleTestCase):
    def test_messages_are_escaped_and_errors_stand_out(self):
        html = render_to_string('gigs/layout.html', {'messages': [
            Message(constants.SUCCESS, 'Saved <b>it</b>'), Message(constants.ERROR, 'Refused')]})
        self.assertInHTML('<p class="status-success">Saved &lt;b&gt;it&lt;/b&gt;</p>', html)
        self.assertInHTML('<p class="status-error">Refused</p>', html)


class SideBySideTests(LayoutBase):
    def test_pages_not_moved_yet_keep_the_old_base(self):
        self.client.force_login(self.musician)
        response = self.client.get(reverse('gigs:my_profile'))
        self.assertTemplateUsed(response, 'gigs/base.html')
        self.assertContains(response, 'css/style.css')
        self.assertNotContains(response, 'css/site.css')

    def test_moved_pages_load_only_our_own_files(self):
        html = self.moved_page()
        self.assertIn('css/site.css', html)
        self.assertNotIn('css/style.css', html)
        self.assertNotRegex(html, r'(src|href)="(https?:)?//')

    def test_the_stylesheet_only_names_font_files_that_exist(self):
        css = Path(finders.find('find_my_gig/css/site.css'))
        fonts = re.findall(r"url\('([^']+)'\)", css.read_text())
        self.assertEqual(len(fonts), 4)
        for font in fonts:
            self.assertTrue((css.parent / font).is_file(), font)


class MenuJsTests(SimpleTestCase):
    def test_menu_behaviour(self):
        node = shutil.which('node')
        if node is None:
            self.skipTest('node is not installed')
        script = Path(__file__).parent / 'js' / 'menu.test.js'
        result = subprocess.run([node, str(script)], capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
