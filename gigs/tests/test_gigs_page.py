import datetime
import re
import shutil
import subprocess
from pathlib import Path

from django.contrib.auth.models import User
from django.test import SimpleTestCase, override_settings
from django.urls import reverse

from gigs.gig_filters import describe_deadline
from gigs.models import Application, Musician
from gigs.tests.test_gig_filters import CHOICE_VALUES, GigFilterTestCase

CHECKED = re.compile(r'<input type="(?:radio|checkbox)" name="(\w+)" value="([^"]*)" checked>')


class HeadingTests(GigFilterTestCase):
    def heading(self, **query):
        return self.open_page(**query).context['heading']

    def test_singular_plural_and_none(self):
        self.assertEqual(self.heading(), 'No gigs need a player')
        self.add_gig(req_instruments='Drums')
        self.assertEqual(self.heading(instrument='Drums'), '1 gig needs a drummer')
        self.add_gig(req_instruments='Drums')
        self.assertEqual(self.heading(instrument='Drums'), '2 gigs need a drummer')

    def test_every_instrument_has_its_own_words(self):
        self.assertEqual([self.heading(instrument=value) for value in CHOICE_VALUES], [
            'No gigs need a player', 'No gigs need a keys player', 'No gigs need a bassist',
            'No gigs need a singer', 'No gigs need a drummer', 'No gigs need a guitarist',
            'No gigs need another instrument'])

    def test_urgent_and_city(self):
        self.add_gig(is_urgent=True, location='Upstairs, Leeds')
        self.assertEqual(self.heading(urgent='1', city='leeds'), '1 urgent gig needs a player in Leeds')

    def test_past_gigs_are_not_said_to_need_anyone(self):
        self.add_gig(req_instruments='Drums', deadline=self.today - datetime.timedelta(days=1))
        self.assertEqual(self.heading(instrument='Drums', show_past='1'), '1 gig for a drummer, past ones included')
        self.add_gig(req_instruments='Drums', is_urgent=True)
        self.assertEqual(self.heading(show_past='1'), '2 gigs for a player, past ones included')
        self.assertEqual(self.heading(show_past='1', urgent='1', city='Glasgow'),
                         '1 urgent gig for a player in Glasgow, past ones included')
        self.assertEqual(self.heading(show_past='1', instrument='Bass'), 'No gigs for a bassist, past ones included')

    def test_yours(self):
        self.client.force_login(self.musician_user)
        self.assertEqual(self.heading(yours='1'), 'No gigs saved or applied for')
        self.musician_user.saved_gigs.add(self.add_gig(is_urgent=True))
        self.assertEqual(self.heading(yours='1', instrument='Guitar', urgent='1', city='Glasgow'),
                         '1 urgent guitarist gig in Glasgow saved or applied for')

    def test_it_counts_all_pages(self):
        for _ in range(23):
            self.add_gig()
        self.assertEqual(self.heading(page='2'), '23 gigs need a player')

    def test_it_is_announced(self):
        self.assertRegex(self.open_page().content.decode(), r'<div role="status"><h2[^>]*>No gigs need a player</h2>')


class DeadlineTests(SimpleTestCase):
    def test_words_for_a_closing_date(self):
        today = datetime.date(2026, 12, 28)
        for days, words in ((0, 'Closes today'), (1, 'Closes tomorrow'), (2, 'By 30 Dec'), (10, 'By 7 Jan'),
                            (364, 'By 27 Dec'), (365, 'By 28 Dec 2027'), (-1, 'Closed 27 Dec'),
                            (-365, 'Closed 28 Dec 2025')):
            with self.subTest(days=days):
                self.assertEqual(describe_deadline(today + datetime.timedelta(days=days), today), words)


class ControlTests(GigFilterTestCase):
    def controls(self, **query):
        return dict(CHECKED.findall(self.open_page(**query).content.decode()))

    def test_the_controls_show_the_filters_of_the_address(self):
        self.client.force_login(self.musician_user)
        self.assertEqual(self.controls(), {'instrument': ''})
        self.assertEqual(self.controls(instrument='keys', urgent='1', yours='1', show_past='1'),
                         {'instrument': 'Keys/Synth', 'urgent': '1', 'yours': '1', 'show_past': '1'})

    def test_yours_is_offered_only_to_a_musician(self):
        for user, offered in ((None, False), (self.band_user, False), (self.musician_user, True)):
            if user:
                self.client.force_login(user)
            with self.subTest(user=user):
                self.assertEqual('name="yours"' in self.open_page(yours='1').content.decode(), offered)

    def test_a_chosen_city_without_open_gigs_stays_chosen(self):
        self.add_gig(location='Glasgow')
        response = self.open_page(city='Leeds <b>')
        self.assertContains(response, '<option selected>Leeds &lt;b&gt;</option>', html=True)
        self.assertContains(response, 'selected>', count=1)
        self.assertContains(self.open_page(city='glasgow'), '<option selected>Glasgow</option>', html=True)

    def test_date_and_sort_are_sent_along(self):
        response = self.open_page(date='2030-01-02', sort='name')
        self.assertContains(response, '<input type="hidden" name="date" value="2030-01-02">', html=True)
        self.assertContains(response, '<input type="hidden" name="sort" value="name">', html=True)
        self.assertNotContains(self.open_page(), 'type="hidden"')

    def test_it_is_a_get_form_with_a_button_and_never_sends_the_page(self):
        html = self.open_page(page='1').content.decode()
        form = html[html.index('<form id="gig-filters"'):html.index('</form>')]
        self.assertIn(f'action="{reverse("gigs:gig_listings")}"', form)
        self.assertNotIn('method=', form)
        self.assertNotIn('name="page"', form)
        self.assertRegex(form, r'<button class="chip" id="send-filters">')

    def test_the_labels_carry_the_counts(self):
        self.add_gig(req_instruments='Violin')
        html = self.open_page().content.decode()
        self.assertEqual(re.findall(r'data-alpha=".7" data-live>(\d+)<', html), ['1', '0', '0', '0', '0', '0', '1'])

    def test_page_links_lead_to_the_list(self):
        for _ in range(21):
            self.add_gig()
        self.assertContains(self.open_page(urgent='0'), 'href="?urgent=0&amp;page=2#gigs-list"')


class EmptyListTests(GigFilterTestCase):
    def test_a_filtered_list_offers_all_gigs(self):
        response = self.open_page(instrument='Bass')
        self.assertContains(response, 'No gigs need a bassist')
        self.assertContains(response, 'Show all gigs')
        self.assertContains(response, 'Clear filters')

    def test_without_filters_there_is_nothing_to_clear(self):
        response = self.open_page()
        self.assertContains(response, 'There are no open gigs right now')
        self.assertNotContains(response, 'Show all gigs')
        self.assertNotContains(response, 'Clear filters')

    @override_settings(DEMO_MODE=True)
    def test_the_filters_come_before_the_demo_banner(self):
        html = self.open_page().content.decode()
        self.assertLess(html.index('id="says"'), html.index('id="demo-banner"'))


class RowTests(GigFilterTestCase):
    def row(self, gig, user=None, **query):
        if user:
            self.client.force_login(user)
        html = self.open_page(**query).content.decode()
        items = re.findall(r'<li>.*?</li>', html, re.DOTALL)
        return next(item for item in items if f'id="gig-{gig.id}"' in item)

    def test_a_row_opens_the_gig_and_escapes_its_words(self):
        gig = self.add_gig(title='<b>Loud</b>', location='SWG3, Glasgow', is_urgent=True)
        row = self.row(gig)
        self.assertIn(f'href="{reverse("gigs:gig_detail", args=[gig.id])}"', row)
        self.assertIn('&lt;b&gt;Loud&lt;/b&gt;', row)
        self.assertIn('Band, Glasgow', row)
        self.assertIn('Urgent', row)
        self.assertNotIn('<button', row)

    def test_a_place_without_a_city_is_shown_as_written(self):
        self.assertIn('Band, TBC', self.row(self.add_gig(location='TBC')))

    def test_a_musician_can_apply_and_withdraw(self):
        gig = self.add_gig()
        self.assertRegex(self.row(gig, self.musician_user), r'<button[^>]*apply-btn[^>]*>Apply</button>')
        Application.objects.create(applicant=self.musician_user, listing=gig)
        row = self.row(gig)
        self.assertRegex(row, r'<button[^>]*withdraw-btn[^>]*>Withdraw</button>')
        self.assertIn('<b>Applied</b>', row)
        self.assertNotIn('Leave a review', row)

    def test_an_accepted_musician_can_leave_a_review(self):
        gig = self.add_gig()
        Application.objects.create(applicant=self.musician_user, listing=gig, status=Application.ACCEPTED)
        self.assertIn(reverse('gigs:submit_review', args=[gig.id]), self.row(gig, self.musician_user))

    def test_a_closed_gig_can_be_withdrawn_from_but_not_applied_to(self):
        gig = self.add_gig(deadline=self.today - datetime.timedelta(days=1))
        self.assertNotIn('<button', self.row(gig, self.musician_user, show_past='1'))
        Application.objects.create(applicant=self.musician_user, listing=gig)
        self.assertIn('withdraw-btn', self.row(gig, show_past='1'))

    def test_nobody_applies_to_their_own_gig(self):
        gig = self.add_gig()
        self.assertNotIn('<button', self.row(gig, self.band_user))
        Musician.objects.create(user=self.band_user)
        self.assertNotIn('<button', self.row(gig, User.objects.get(pk=self.band_user.pk)))

    def test_a_saved_gig_says_so(self):
        gig = self.add_gig()
        self.musician_user.saved_gigs.add(gig)
        self.assertIn('<b>Saved</b>', self.row(gig, self.musician_user))


class GigsPageJsTests(SimpleTestCase):
    def run_script(self, name):
        node = shutil.which('node')
        if node is None:
            self.skipTest('node is not installed')
        script = Path(__file__).parent / 'js' / name
        result = subprocess.run([node, str(script)], capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_the_flat_pictures_are_the_drawings(self):
        self.run_script('drawings.test.js')

    def test_the_list_follows_the_filters(self):
        self.run_script('gig_list.test.js')

    def test_the_slide(self):
        self.run_script('slide.test.js')
