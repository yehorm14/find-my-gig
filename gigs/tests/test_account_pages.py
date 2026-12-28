import re
import shutil
import subprocess
from datetime import datetime, timedelta
from pathlib import Path
from unittest import mock

from django.conf import settings
from django.contrib.auth.models import User
from django.contrib.auth.tokens import PasswordResetTokenGenerator
from django.contrib.staticfiles import finders
from django.core import mail
from django.db import connection
from django.template.loader import render_to_string
from django.test import SimpleTestCase, TestCase, override_settings
from django.test.utils import CaptureQueriesContext
from django.urls import reverse

from gigs.forms import UserSignUpForm
from gigs.models import Band, Musician

PASSWORD = 'old-pass-123'
NEW_PASSWORD = 'brand-new-pass-456'
OTHER_SITES = (
    'https://evil.example/',
    'http://evil.example/gigs/',
    'http://testserver.evil.example/',
    'http://testserver@evil.example/',
    '//evil.example/',
    '///evil.example/',
    '////evil.example',
    '/\\evil.example/',
    '\\\\evil.example/',
    'http:///evil.example/',
    'https:evil.example',
    ' //evil.example/',
    '\t//evil.example/',
    '\x08//evil.example/',
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    'java\nscript:alert(1)',
    'data:text/html,hello',
    'ftp://testserver/',
)


def opening_tag(html, element_id):
    return re.search(rf'<[^>]*\sid="{re.escape(element_id)}"[^>]*>', html).group(0)


def visible_error(html, field_name):
    found = re.search(rf'<p class="err" id="id_{field_name}_error">([^<]*)</p>', html)
    return found and found.group(1)


class AccountPageBase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = User.objects.create_user('flowuser', email='flow@example.com', password=PASSWORD)
        Musician.objects.create(user=cls.user)

    def assertFieldError(self, html, field_name, message):
        tag = opening_tag(html, f'id_{field_name}')
        self.assertIn(message, visible_error(html, field_name) or '')
        self.assertIn('aria-invalid="true"', tag)
        self.assertRegex(tag, rf'aria-describedby="[^"]*\bid_{field_name}_error"')

    def assertFocusStartsAt(self, html, element_id):
        self.assertEqual(html.count(' autofocus'), 1)
        self.assertIn(' autofocus', opening_tag(html, element_id))


class ReturnAfterSignInTests(AccountPageBase):
    def sign_in(self, address):
        return self.client.post(address, {'username': 'flowuser', 'password': PASSWORD})

    def sign_in_link(self, address):
        html = self.client.get(address).content.decode()
        return re.search(r'href="(/login/[^"]*)"', html).group(1).replace('&amp;', '&')

    def test_the_sign_in_link_leads_back_to_the_page_it_was_on(self):
        for address in ('/gigs/?instrument=Bass&city=New+York&page=1', '/musicians/', '/bands/?q=a%26b'):
            with self.subTest(address=address):
                self.client.logout()
                response = self.sign_in(self.sign_in_link(address))
                self.assertRedirects(response, address)

    def test_the_start_page_leads_to_the_dashboard_until_something_is_chosen_there(self):
        self.assertEqual(self.sign_in_link('/'), reverse('gigs:login'))
        self.assertRedirects(self.sign_in(self.sign_in_link('/?city=Leeds&page=1')), '/gigs/?city=Leeds&page=1')

    def test_the_menu_link_is_replaced_together_with_the_gig_list(self):
        html = self.client.get('/gigs/?city=Leeds').content.decode()
        live = re.search(r'<div id="sign-in-entry" data-live>(.*?)</div>', html, re.DOTALL).group(1)
        self.assertInHTML('<a href="/login/?next=%2Fgigs%2F%3Fcity%3DLeeds">Sign in</a>', live)

    def test_a_page_for_members_comes_back_after_signing_in(self):
        response = self.client.get(reverse('gigs:my_inbox'))
        self.assertRedirects(self.sign_in(response.url), reverse('gigs:my_inbox'))

    def test_a_wrong_password_does_not_lose_the_way_back(self):
        html = self.client.post('/login/?next=/musicians/', {'username': 'flowuser', 'password': 'no'}).content.decode()
        self.assertInHTML('<input type="hidden" name="next" value="/musicians/">', html)
        response = self.client.post('/login/', {'username': 'flowuser', 'password': PASSWORD, 'next': '/musicians/'})
        self.assertRedirects(response, '/musicians/')

    def test_looking_at_sign_up_does_not_lose_the_way_back(self):
        html = self.client.get('/login/?next=/gigs/%3Fcity%3DLeeds%26page%3D1').content.decode()
        sign_up = re.search(r'href="(/signup/\?next=[^"]*)"', html).group(1)
        self.assertRedirects(self.sign_in(self.sign_in_link(sign_up)), '/gigs/?city=Leeds&page=1')

    def test_account_pages_are_not_a_place_to_return_to(self):
        for name in ('home', 'login', 'signup', 'password_reset', 'password_reset_done', 'password_reset_complete'):
            with self.subTest(page=name):
                self.assertEqual(self.sign_in_link(reverse(f'gigs:{name}')), reverse('gigs:login'))

    def test_a_reset_link_is_never_copied_into_another_address(self):
        address = reverse('gigs:password_reset_confirm', args=['MQ', 'secret-token'])
        self.assertNotContains(self.client.get(address), 'secret-token')

    def test_a_page_that_does_not_exist_is_not_a_place_to_return_to(self):
        for address in ('/no-such-page/', '/gigs/999999/', '/bands/999999/?page=2'):
            with self.subTest(address=address):
                html = self.client.get(address).content.decode()
                self.assertEqual(re.search(r'href="(/login/[^"]*)"', html).group(1), reverse('gigs:login'))

    def test_signing_in_or_out_is_not_a_place_to_return_to(self):
        for address in ('/login/', '/logout/', '/logout', '/login/?next=/login/', '/%6cogout/', 'http://testserver/logout/',
                        '/gigs/../logout/', '.', '?next=/login/'):
            with self.subTest(address=address):
                self.client.logout()
                signed_in = self.client.post('/login/', {'username': 'flowuser', 'password': PASSWORD, 'next': address})
                self.assertRedirects(signed_in, reverse('gigs:dashboard'))
                self.assertRedirects(self.client.get('/login/', {'next': address}), reverse('gigs:dashboard'))

    def test_another_site_is_never_opened(self):
        for target in OTHER_SITES:
            for in_form in (False, True):
                with self.subTest(target=target, in_form=in_form):
                    self.client.logout()
                    data = {'username': 'flowuser', 'password': PASSWORD}
                    if in_form:
                        response = self.client.post('/login/', {**data, 'next': target})
                    else:
                        response = self.client.post('/login/', data, query_params={'next': target})
                    self.assertRedirects(response, reverse('gigs:dashboard'))

    def test_another_site_is_not_opened_for_people_already_signed_in(self):
        self.client.force_login(self.user)
        for target in OTHER_SITES:
            with self.subTest(target=target):
                response = self.client.get('/login/', {'next': target})
                self.assertRedirects(response, reverse('gigs:dashboard'))

    def test_another_site_is_not_written_into_the_form(self):
        for target in OTHER_SITES:
            with self.subTest(target=target):
                self.assertNotContains(self.client.get('/login/', {'next': target}), 'name="next"')

    def test_no_link_on_an_account_page_leaves_the_site(self):
        for name in ('login', 'signup', 'password_reset'):
            for target in OTHER_SITES:
                with self.subTest(page=name, target=target):
                    html = self.client.get(reverse(f'gigs:{name}'), {'next': target}).content.decode()
                    for link in re.findall(r'href="([^"]*)"', html):
                        self.assertRegex(link, r'^(/(?![/\\])|#)')


class SignInErrorTests(AccountPageBase):
    def answer(self, **data):
        response = self.client.post(reverse('gigs:login'), data)
        self.assertEqual(response.status_code, 200)
        return response.content.decode()

    def test_a_wrong_password(self):
        html = self.answer(username='flowuser', password='wrong-secret')
        self.assertFieldError(html, 'password', 'Username or password was incorrect. Please try again.')
        self.assertFocusStartsAt(html, 'id_password')
        self.assertIn('value="flowuser"', opening_tag(html, 'id_username'))
        self.assertNotIn('wrong-secret', html)

    def test_an_unknown_name_gets_the_same_answer_as_a_wrong_password(self):
        known, unknown = (visible_error(self.answer(username=name, password='wrong'), 'password')
                          for name in ('flowuser', 'nobody'))
        self.assertEqual(known, unknown)

    def test_empty_fields(self):
        html = self.answer(username='', password='')
        self.assertFieldError(html, 'username', 'Enter your username.')
        self.assertFieldError(html, 'password', 'Enter your password.')
        self.assertFocusStartsAt(html, 'id_username')

    def test_a_fresh_page_has_no_errors_and_leaves_focus_alone(self):
        for name in ('login', 'signup', 'password_reset'):
            with self.subTest(page=name):
                html = self.client.get(reverse(f'gigs:{name}')).content.decode()
                self.assertNotIn('aria-invalid', html)
                self.assertNotIn('autofocus', html)
                self.assertNotRegex(html, r'class="err"(?![^>]* hidden)')


class SignUpErrorTests(AccountPageBase):
    typed = {'username': 'new_band', 'email': 'nb@example.com', 'user_type': 'band', 'band_name': 'The Rockers',
             'password1': 'SecurePassword123!', 'password2': 'SecurePassword123!'}

    def answer(self, **changes):
        response = self.client.post(reverse('gigs:signup'), {**self.typed, **changes})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(User.objects.count(), 1)
        self.assertFalse(Band.objects.exists())
        return response.content.decode()

    def test_every_problem_is_next_to_its_field(self):
        for changes, field, message in (
            ({'username': ''}, 'username', 'Enter a username.'),
            ({'username': 'flowuser'}, 'username', 'already exists'),
            ({'username': 'two words'}, 'username', 'valid username'),
            ({'email': ''}, 'email', 'Enter your email address.'),
            ({'email': 'nope'}, 'email', 'Enter a valid email address.'),
            ({'band_name': ' '}, 'band_name', 'Please enter a band or venue name'),
            ({'password1': ''}, 'password1', 'Enter a password.'),
            ({'password1': 'aB3$x', 'password2': 'aB3$x'}, 'password1', 'too short'),
            ({'password1': 'password', 'password2': 'password'}, 'password1', 'too common'),
            ({'password1': '8372910465', 'password2': '8372910465'}, 'password1', 'entirely numeric'),
            ({'password1': 'new_band1', 'password2': 'new_band1'}, 'password1', 'too similar'),
            ({'password2': ''}, 'password2', 'Enter the password again.'),
            ({'password2': 'Different123!'}, 'password2', 'match'),
        ):
            with self.subTest(changes=changes):
                html = self.answer(**changes)
                self.assertFieldError(html, field, message)
                self.assertEqual(html.count('aria-invalid="true"'), 1)
                self.assertFocusStartsAt(html, f'id_{field}')

    def test_what_was_typed_stays_except_the_passwords(self):
        html = self.answer(email='nope')
        self.assertIn('value="new_band"', opening_tag(html, 'id_username'))
        self.assertIn('value="nope"', opening_tag(html, 'id_email'))
        self.assertIn('value="The Rockers"', opening_tag(html, 'id_band_name'))
        self.assertRegex(html, r'id="radio-band" value="band"\s+checked')
        self.assertNotIn('SecurePassword123!', html)

    def test_several_problems_show_together_and_focus_goes_to_the_first(self):
        html = self.answer(username='', email='', band_name='')
        for field in ('username', 'email', 'band_name'):
            self.assertTrue(visible_error(html, field), field)
        self.assertFocusStartsAt(html, 'id_band_name')

    def test_an_unknown_account_type(self):
        for user_type in ('', 'admin'):
            with self.subTest(user_type=user_type):
                html = self.answer(user_type=user_type)
                self.assertEqual(visible_error(html, 'user_type'), 'Please select an account type.')
                self.assertIn('aria-describedby="id_user_type_error"', html)
                self.assertFocusStartsAt(html, 'radio-musician')

    def test_a_musician_is_not_asked_for_a_band_name(self):
        response = self.client.post(reverse('gigs:signup'), {
            **self.typed, 'user_type': 'musician', 'band_name': 'x' * 51})
        self.assertRedirects(response, reverse('gigs:my_profile'))
        self.assertFalse(Band.objects.exists())

    def test_a_name_in_another_unicode_form_can_sign_in_afterwards(self):
        name = 'Zo\u0065\u0308_\uff21'
        self.client.post(reverse('gigs:signup'), {**self.typed, 'username': name})
        self.client.logout()
        response = self.client.post(reverse('gigs:login'), {'username': name, 'password': self.typed['password1']})
        self.assertRedirects(response, reverse('gigs:dashboard'))

    def test_typed_text_is_escaped(self):
        self.assertNotIn('<script>x', self.answer(username='"><script>x', band_name='"><script>x'))


class SimultaneousSignUpTests(AccountPageBase):
    def test_losing_the_race_for_a_name_is_explained_next_to_the_field(self):
        save = UserSignUpForm.save

        def save_after_someone_else(form):
            User.objects.create_user('new_band')
            return save(form)

        with mock.patch.object(UserSignUpForm, 'save', save_after_someone_else):
            response = self.client.post(reverse('gigs:signup'), SignUpErrorTests.typed)
        self.assertEqual(response.status_code, 200)
        html = response.content.decode()
        self.assertFieldError(html, 'username', 'A user with that username already exists.')
        self.assertFocusStartsAt(html, 'id_username')
        self.assertIn('value="nb@example.com"', opening_tag(html, 'id_email'))
        self.assertFalse(Band.objects.exists())
        self.assertNotIn('_auth_user_id', self.client.session)

    def test_the_account_and_its_profile_are_kept_together_or_not_at_all(self):
        self.client.raise_request_exception = False
        with mock.patch('gigs.views.Band.objects.create', side_effect=RuntimeError), \
                self.assertLogs('django.request', 'ERROR'):
            self.client.post(reverse('gigs:signup'), SignUpErrorTests.typed)
        self.assertFalse(User.objects.filter(username='new_band').exists())

    def test_the_transaction_starts_with_a_write_so_that_a_second_one_waits_for_it(self):
        with CaptureQueriesContext(connection) as queries:
            self.client.post(reverse('gigs:signup'), SignUpErrorTests.typed)
        statements = [query['sql'] for query in queries]
        first = next(i for i, sql in enumerate(statements) if sql.startswith('SAVEPOINT'))
        self.assertTrue(statements[first + 1].startswith('INSERT INTO "auth_user"'), statements[first + 1])


class BandNameFieldTests(AccountPageBase):
    def test_the_stylesheet_hides_the_band_name_while_musician_is_chosen(self):
        css = Path(finders.find('find_my_gig/css/site.css')).read_text()
        rule = r'(?:^|[,}])\s*\.form:has\(#radio-musician:checked\) #band-name-field\s*(?:,[^{}]*)?\{([^}]*)\}'
        self.assertRegex(re.search(rule, css, re.MULTILINE).group(1), r'display:\s*none')

    def test_the_page_has_what_that_rule_looks_for(self):
        html = self.client.get(reverse('gigs:signup')).content.decode()
        form = html[html.index('<form method="post" class="wrap form one"'):html.index('</form>', html.index('id="radio-musician"'))]
        self.assertIn(' checked', opening_tag(form, 'radio-musician'))
        self.assertRegex(form, r'<div id="band-name-field"><div class="field">\s*<label for="id_band_name">')


class PasswordManagerTests(AccountPageBase):
    def assertAutocomplete(self, address, expected):
        html = self.client.get(address, follow=True).content.decode()
        for field, value in expected.items():
            with self.subTest(address=address, field=field):
                self.assertIn(f'autocomplete="{value}"', opening_tag(html, f'id_{field}'))

    def test_every_field_with_a_standard_value_names_it(self):
        self.assertAutocomplete('/login/', {'username': 'username', 'password': 'current-password'})
        self.assertAutocomplete('/signup/', {
            'username': 'username', 'email': 'email', 'band_name': 'organization',
            'password1': 'new-password', 'password2': 'new-password'})
        self.assertAutocomplete('/password-reset/', {'email': 'email'})


class PasswordResetTests(AccountPageBase):
    def ask_for_a_link(self, email='flow@example.com'):
        response = self.client.post(reverse('gigs:password_reset'), {'email': email}, follow=True)
        self.assertRedirects(response, reverse('gigs:password_reset_done'))
        self.assertContains(response, 'Check your email')
        return re.search(r'http://testserver(/reset/\S+)', mail.outbox[-1].body).group(1) if mail.outbox else None

    def assertLinkRefused(self, link):
        response = self.client.get(link, follow=True)
        self.assertContains(response, 'This link no longer works')
        self.assertContains(response, f'href="{reverse("gigs:password_reset")}"')
        self.assertNotContains(response, 'type="password"')

    def test_from_a_forgotten_password_to_signing_in_with_the_new_one(self):
        self.assertContains(self.client.get('/login/'), f'href="{reverse("gigs:password_reset")}"')
        page = self.client.get(self.ask_for_a_link(), follow=True)
        response = self.client.post(page.redirect_chain[-1][0], {
            'new_password1': NEW_PASSWORD, 'new_password2': NEW_PASSWORD}, follow=True)
        self.assertRedirects(response, reverse('gigs:password_reset_complete'))
        self.assertContains(response, f'href="{reverse("gigs:login")}"')
        self.assertFalse(self.client.login(username='flowuser', password=PASSWORD))
        response = self.client.post('/login/', {'username': 'flowuser', 'password': NEW_PASSWORD})
        self.assertRedirects(response, reverse('gigs:dashboard'))

    def test_a_used_link_is_refused(self):
        link = self.ask_for_a_link()
        page = self.client.get(link, follow=True)
        self.client.post(page.redirect_chain[-1][0], {'new_password1': NEW_PASSWORD, 'new_password2': NEW_PASSWORD})
        self.assertLinkRefused(link)

    def test_an_expired_link_is_refused(self):
        link = self.ask_for_a_link()
        later = datetime.now() + timedelta(seconds=settings.PASSWORD_RESET_TIMEOUT + 60)
        with mock.patch.object(PasswordResetTokenGenerator, '_now', return_value=later):
            self.assertLinkRefused(link)

    def test_a_made_up_link_is_refused(self):
        self.assertLinkRefused(reverse('gigs:password_reset_confirm', args=['MQ', 'made-up']))

    def test_an_unknown_address_gets_the_same_answer_and_no_email(self):
        self.assertIsNone(self.ask_for_a_link('nobody@example.com'))

    def test_a_wrong_address_is_explained(self):
        for email, message in (('', 'Enter your email address.'), ('nope', 'Enter a valid email address.')):
            with self.subTest(email=email):
                html = self.client.post(reverse('gigs:password_reset'), {'email': email}).content.decode()
                self.assertFieldError(html, 'email', message)
                self.assertFocusStartsAt(html, 'id_email')
        self.assertIn('value="nope"', opening_tag(html, 'id_email'))

    def test_a_refused_new_password_is_explained(self):
        address = self.client.get(self.ask_for_a_link(), follow=True).redirect_chain[-1][0]
        for first, second, field, message in (
            ('', NEW_PASSWORD, 'new_password1', 'Enter a password.'),
            ('12345', '12345', 'new_password1', 'too short'),
            (NEW_PASSWORD, 'other', 'new_password2', 'match'),
        ):
            with self.subTest(first=first, second=second):
                html = self.client.post(address, {'new_password1': first, 'new_password2': second}).content.decode()
                self.assertFieldError(html, field, message)
                self.assertFocusStartsAt(html, f'id_{field}')
                self.assertNotIn(NEW_PASSWORD, html)
        self.assertTrue(User.objects.get(pk=self.user.pk).check_password(PASSWORD))


class NewLookTests(AccountPageBase):
    pages = ('/login/', '/signup/', '/password-reset/', '/password-reset/done/', '/reset/MQ/made-up/', '/reset/done/')

    def test_account_pages_use_the_new_layout_and_no_inline_code(self):
        for page in self.pages:
            with self.subTest(page=page):
                response = self.client.get(page)
                html = response.content.decode()
                self.assertTemplateUsed(response, 'gigs/layout.html')
                self.assertNotIn('css/style.css', html)
                self.assertNotRegex(html, r'\s(style|onclick)=|<script(?![^>]*\ssrc=)|(src|href)="(https?:)?//')

    @override_settings(DEMO_MODE=True)
    def test_the_demo_can_be_started_from_every_account_page(self):
        User.objects.create_user('musician_1')
        for page in self.pages:
            with self.subTest(page=page):
                html = self.client.get(page).content.decode()
                action = re.search(r'action="([^"]+)"><[^>]+><button[^>]*>Try as musician', html).group(1)
                self.assertRedirects(self.client.post(action), reverse('gigs:dashboard'), fetch_redirect_response=False)
                self.client.logout()


class MissingPageTests(AccountPageBase):
    def test_visitors_and_members_see_the_new_404_page(self):
        for user in (None, self.user):
            for address in ('/no-such-page/', '/gigs/999999/'):
                with self.subTest(user=user, address=address):
                    if user:
                        self.client.force_login(user)
                    response = self.client.get(address)
                    self.assertContains(response, 'Page not found', status_code=404)
                    self.assertTemplateUsed(response, 'gigs/layout.html')
                    self.assertContains(response, f'href="{reverse("gigs:gig_listings")}"', status_code=404)

    def test_the_address_is_escaped(self):
        self.assertNotContains(self.client.get('/no/<script>x'), '<script>x', status_code=404)


class RefusedFormTests(AccountPageBase):
    def setUp(self):
        self.browser = self.client_class(enforce_csrf_checks=True)
        self.sign_in_form = {'username': 'flowuser', 'password': PASSWORD}

    def token(self):
        return self.browser.get(reverse('gigs:login')).cookies['csrftoken'].value

    def assertRefused(self, response):
        self.assertEqual(response.status_code, 403)
        self.assertTemplateUsed(response, '403_csrf.html')
        html = response.content.decode()
        self.assertIn('Nothing was saved', html)
        for name in ('home', 'login'):
            self.assertIn(f'href="{reverse(f"gigs:{name}")}"', html)

    def test_a_form_opened_before_signing_in_elsewhere(self):
        data = {**self.sign_in_form, 'csrfmiddlewaretoken': self.token()}
        self.assertEqual(self.browser.post(reverse('gigs:login'), data).status_code, 302)
        self.assertRefused(self.browser.post(reverse('gigs:login'), data))

    def test_a_form_without_a_valid_token_changes_nothing(self):
        self.token()
        for token in ({}, {'csrfmiddlewaretoken': 'x' * 64}):
            with self.subTest(token=token):
                self.assertRefused(self.browser.post(reverse('gigs:login'), {**self.sign_in_form, **token}))
                self.assertNotIn('_auth_user_id', self.browser.session)
                self.assertRefused(self.browser.post(reverse('gigs:signup'), {**SignUpErrorTests.typed, **token}))
                self.assertEqual(User.objects.count(), 1)

    def test_a_valid_token_is_still_accepted(self):
        data = {**self.sign_in_form, 'csrfmiddlewaretoken': self.token()}
        self.assertRedirects(self.browser.post(reverse('gigs:login'), data), reverse('gigs:dashboard'))

    def test_the_page_is_the_same_without_any_context(self):
        response = self.browser.post(reverse('gigs:login'), self.sign_in_form)
        self.assertEqual(response.content.decode(), render_to_string('403_csrf.html'))


class ServerErrorTests(TestCase):
    source = Path(settings.BASE_DIR, 'templates', '500.html')

    def test_a_crash_shows_the_page_without_asking_the_database(self):
        self.client.raise_request_exception = False
        with mock.patch('gigs.views.read_gig_filters', side_effect=RuntimeError('secret detail')), \
                self.assertLogs('django.request', 'ERROR'), self.assertNumQueries(0):
            response = self.client.get('/')
        self.assertEqual(response.status_code, 500)
        self.assertEqual(response.content.decode(), self.source.read_text())

    def test_the_file_needs_nothing_but_itself(self):
        html = self.source.read_text()
        self.assertNotRegex(html, r'{%|{{|{#|<script|<link|@import|url\(|src=')


class FieldsJsTests(SimpleTestCase):
    def test_form_checks_in_the_browser(self):
        node = shutil.which('node')
        if node is None:
            self.skipTest('node is not installed')
        script = Path(__file__).parent / 'js' / 'fields.test.js'
        result = subprocess.run([node, str(script)], capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
