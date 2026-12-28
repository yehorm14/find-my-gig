import json
import random
import re
import shutil
import subprocess
from datetime import timedelta
from pathlib import Path

from django.test import SimpleTestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from gigs.gig_filters import city_of
from gigs.models import Listing
from gigs.tests.test_views import ViewBaseTestCase

PAGE = reverse('gigs:create_gig')
ADDRESS = reverse('gigs:create_gig_listing')


def options(html, name):
    choices = re.search(rf'<select name="{name}".*?</select>', html, re.DOTALL).group(0)
    return re.findall(r'<option value="([^"]+)"[^>]*>([^<]+)</option>', choices)


class PostGigTestCase(ViewBaseTestCase):
    def setUp(self):
        self.client.force_login(self.band_user)

    def gig(self, **changes):
        return {'title': 'Drummer wanted', 'req_instruments': 'Drums', 'date': str(timezone.localdate()),
                'venue': 'SWG3', 'city': 'Glasgow', 'description': 'Weekly rehearsals', **changes}

    def post(self, **changes):
        return self.client.post(ADDRESS, json.dumps(self.gig(**changes)), content_type='application/json')

    def assertRefused(self, field, message, code, **changes):
        before = Listing.objects.count()
        response = self.post(**changes)
        self.assertEqual(response.status_code, 400)
        answer = response.json()
        self.assertEqual(answer['error'], code)
        self.assertEqual(list(answer['errors']), [field])
        self.assertIn(message, ' '.join(answer['errors'][field]))
        self.assertEqual(Listing.objects.count(), before)


class PageTests(PostGigTestCase):
    def test_the_form_has_the_new_look_and_no_errors_yet(self):
        response = self.client.get(PAGE)
        html = response.content.decode()
        self.assertTemplateUsed(response, 'gigs/layout.html')
        self.assertNotIn('css/style.css', html)
        self.assertNotIn('aria-invalid', html)
        labels = re.findall(r'<label for="id_\w+">([^<]+)</label>', html)
        self.assertEqual(labels, ['Title', 'Instrument', 'Apply by', 'Venue', 'City', 'Description'])
        self.assertRegex(html, r'<label class="check"><input type="checkbox"[^>]*>Mark as urgent</label>')
        self.assertRegex(html, rf'<input type="date"[^>]* min="{timezone.localdate()}"')

    def test_the_instruments_are_those_of_the_slide(self):
        slide = self.client.get(reverse('gigs:gig_listings')).context['instrument_choices']
        shown = options(self.client.get(PAGE).content.decode(), 'req_instruments')
        self.assertEqual(shown, [(choice['value'], choice['label']) for choice in slide if choice['value']])
        self.assertIn(('Other', 'Other'), shown)

    def test_a_visitor_comes_back_after_signing_in(self):
        self.client.logout()
        response = self.client.get(PAGE)
        self.assertRedirects(response, f'{reverse("gigs:login")}?next={PAGE}')
        response = self.client.post(response.url, {'username': 'banduser', 'password': 'pass123'})
        self.assertRedirects(response, PAGE)

    def test_a_musician_is_told_that_only_bands_can_post(self):
        self.client.force_login(self.musician_user)
        for response in (self.client.get(PAGE), self.client.post(PAGE, self.gig())):
            self.assertContains(response, 'Only bands can post gigs.', status_code=403)
            self.assertNotContains(response, 'id="post-gig"', status_code=403)

    def test_without_javascript_the_page_says_what_is_needed(self):
        self.assertContains(self.client.get(PAGE), 'Turn on JavaScript to post a gig.')

    def test_a_form_sent_before_the_script_was_there_keeps_what_was_typed_and_posts_nothing(self):
        before = Listing.objects.count()
        response = self.client.post(PAGE, self.gig(title='Typed <title>', city='', is_urgent='on'))
        self.assertContains(response, 'Your gig was not posted', status_code=400)
        html = response.content.decode()
        self.assertIn('value="Typed &lt;title&gt;"', html)
        self.assertIn('Weekly rehearsals</textarea>', html)
        self.assertRegex(html, r'<option value="Drums" selected>')
        self.assertRegex(html, r'<input type="checkbox"[^>]* checked>')
        self.assertIn('Add the city.', html)
        self.assertEqual(Listing.objects.count(), before)


class RuleTests(PostGigTestCase):
    def test_a_gig_is_saved_as_typed_and_shown_in_my_gigs(self):
        for urgent in (False, True):
            with self.subTest(urgent=urgent):
                changes = {'is_urgent': 'on'} if urgent else {}
                gig = Listing.objects.get(pk=self.post(title=f'Urgent {urgent}', **changes).json()['listing']['id'])
                self.assertEqual((gig.band, gig.title, gig.req_instruments, gig.location, gig.is_urgent), (
                    self.band, f'Urgent {urgent}', 'Drums', 'SWG3, Glasgow', urgent))
                self.assertEqual((gig.deadline, gig.description), (timezone.localdate(), 'Weekly rehearsals'))
                self.assertContains(self.client.get(reverse('gigs:my_listings')), gig.title)

    def test_a_new_gig_is_found_by_its_city_and_on_the_slide(self):
        for instrument, _ in options(self.client.get(PAGE).content.decode(), 'req_instruments'):
            with self.subTest(instrument=instrument):
                self.post(title=f'Plays {instrument}', req_instruments=instrument, venue='Hall 2, East Wing', city='Leeds')
                found = self.client.get(reverse('gigs:gig_listings'), {'city': 'Leeds', 'instrument': instrument})
                self.assertEqual([gig.title for gig in found.context['gigs']], [f'Plays {instrument}'])

    def test_every_field_that_is_missing_says_so(self):
        for field, message in (
            ('title', 'Give the gig a title.'), ('req_instruments', 'Choose an instrument.'), ('date', 'Choose a date.'),
            ('venue', 'Add the venue.'), ('city', 'Add the city.'), ('description', 'Say what you need.'),
        ):
            for empty in ('', '   ', None):
                with self.subTest(field=field, empty=empty):
                    self.assertRefused(field, message, 'missing_fields', **{field: empty})

    def test_all_missing_fields_are_named_together(self):
        answer = self.client.post(ADDRESS, '{}', content_type='application/json').json()
        self.assertEqual(list(answer['errors']), ['title', 'req_instruments', 'date', 'venue', 'city', 'description'])

    def test_every_other_rule(self):
        yesterday = str(timezone.localdate() - timedelta(days=1))
        for field, value, message, code in (
            ('title', 'x' * 51, 'This has 51 characters. Up to 50 fit.', 'field_too_long'),
            ('description', 'x' * 1001, 'This has 1001 characters. Up to 1000 fit.', 'field_too_long'),
            ('venue', 'x' * 92, 'Take out at least 1 character.', 'field_too_long'),
            ('req_instruments', 'Kazoo', 'Choose an instrument.', 'invalid_data'),
            ('date', yesterday, 'Choose today or later.', 'invalid_data'),
            ('date', '2027-02-30', 'Choose a valid date.', 'invalid_data'),
            ('date', 5, 'Choose a valid date.', 'invalid_data'),
            ('city', 'Leeds, UK', 'Write only the city', 'invalid_data'),
            ('city', 'Leeds LS1', 'Write only the city', 'invalid_data'),
        ):
            with self.subTest(field=field, value=value):
                self.assertRefused(field, message, code, **{field: value})

    def test_texts_at_the_limit_are_saved(self):
        answer = self.post(title='x' * 50, description='y' * 1000, venue='z' * 91).json()
        self.assertEqual(len(answer['listing']['location']), 100)

    def test_the_list_reads_every_accepted_city_as_it_was_typed(self):
        pick = random.Random(83)
        letters = 'ab Zé-\'.,;/1²٣ '
        accepted = 0
        for _ in range(300):
            venue, city = (''.join(pick.choices(letters, k=pick.randint(1, 5))) for _ in range(2))
            answer = self.post(venue=venue, city=city).json()
            if answer['success']:
                accepted += 1
                self.assertEqual(city_of(answer['listing']['location']), city.strip(), (venue, city))
            else:
                self.assertLessEqual(set(answer['errors']), {'venue', 'city'})
        self.assertGreater(accepted, 30)

    @override_settings(DEMO_MODE=True)
    def test_the_demo_says_that_nothing_was_saved(self):
        before = Listing.objects.count()
        response = self.post()
        self.assertEqual(response.status_code, 403)
        self.assertIn('changes are not saved', response.json()['message'])
        self.assertContains(self.client.post(PAGE, self.gig()), 'changes are not saved', status_code=403)
        self.assertEqual(Listing.objects.count(), before)


class PostGigJsTests(SimpleTestCase):
    def test_posting(self):
        node = shutil.which('node')
        if node is None:
            self.skipTest('node is not installed')
        script = Path(__file__).parent / 'js' / 'post_gig.test.js'
        result = subprocess.run([node, str(script)], capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
