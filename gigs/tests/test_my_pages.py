import datetime
import json
import re
from unittest import mock
from urllib.parse import urlencode

from django.contrib.auth.models import User
from django.db import connection
from django.test import override_settings
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone

from gigs.gig_filters import describe_loss
from gigs.models import Application, Band, BandInterest, Listing, Musician, Review
from gigs.tests.test_views import ViewBaseTestCase

MUSICIAN_PAGES = ('my_applications', 'my_bookmarks', 'my_inbox')
BAND_PAGES = ('my_listings', 'my_reach_outs')
LONG_NAME = 'Ü' * 50


class MyPagesTestCase(ViewBaseTestCase):
    def html(self, name, user=None, **query):
        self.client.force_login(user or self.musician_user)
        return self.client.get(reverse(f'gigs:{name}'), query).content.decode()

    def add_gig(self, title='Gig', days=5, **fields):
        return Listing.objects.create(**{
            'band': self.band, 'title': title, 'deadline': timezone.localdate() + datetime.timedelta(days=days),
            'is_urgent': False, 'description': 'd', 'location': 'SWG3, Glasgow', 'req_instruments': 'Bass', **fields})

    def add_musician(self, username):
        return Musician.objects.create(user=User.objects.create_user(username), instruments='Bass')

    def add_band(self, username):
        return Band.objects.create(user=User.objects.create_user(username), name=username)

    def apply(self, listing, status=Application.PENDING, user=None):
        return Application.objects.create(applicant=user or self.musician_user, listing=listing, status=status)

    def titles(self, html):
        return re.findall(r'<span class="row-main"><b>([^<]*)</b>', html)

    def labels(self, html):
        return re.findall(r'<span class="row-side">\s*<span>(?:<b[^>]*>([^<]*)</b>)?</span>', html)

    def details(self, html):
        return re.search(r'<article class="detail".*?</article>', html, re.DOTALL).group()

    def empty(self, html):
        return re.search(r'<div class="empty">(.*?)</div>', html, re.DOTALL).group(1)


class WhoSeesWhatTests(MyPagesTestCase):
    def test_every_page_has_the_new_look(self):
        for user, names in ((self.musician_user, ('dashboard', *MUSICIAN_PAGES, 'my_reviews')),
                            (self.band_user, ('dashboard', *BAND_PAGES, 'my_reviews'))):
            for name in names:
                with self.subTest(name=name):
                    html = self.html(name, user)
                    self.assertIn('css/site.css', html)
                    self.assertNotIn('css/style.css', html)
                    self.assertNotRegex(html, r'(src|href)="(https?:)?//')

    def test_visitors_sign_in_first(self):
        for name in ('dashboard', *MUSICIAN_PAGES, *BAND_PAGES, 'my_reviews'):
            address = reverse(f'gigs:{name}')
            self.assertRedirects(self.client.get(address), f'{reverse("gigs:login")}?next={address}')

    def test_signing_in_again_leads_back_to_the_open_gig(self):
        gig = self.add_gig()
        self.apply(gig)
        gig.bookmarks.add(self.musician_user)
        for user, name in ((self.musician_user, 'my_applications'), (self.musician_user, 'my_bookmarks'), (self.band_user, 'my_listings')):
            with self.subTest(name=name):
                user.set_password('Password123!')
                user.save()
                self.client.logout()
                page = f'{reverse(f"gigs:{name}")}?gig={gig.id}'
                sign_in = self.client.get(page).url
                self.assertEqual(sign_in, f'{reverse("gigs:login")}?{urlencode({"next": page}, safe="/")}')
                back = self.client.post(sign_in, {'username': user.username, 'password': 'Password123!', 'next': page}, follow=True)
                self.assertEqual(back.redirect_chain, [(page, 302)])
                self.assertIn(f'data-item-id="{gig.id}"', self.details(back.content.decode()))
                self.assertNotContains(back, 'sign-in-entry')

    def test_an_account_without_a_profile_is_not_sent_round_by_signing_in(self):
        User.objects.create_user('nobody', password='Password123!')
        login = reverse('gigs:login')
        for page in (login, reverse('gigs:logout')):
            with self.subTest(page=page):
                self.client.logout()
                account = {'username': 'nobody', 'password': 'Password123!', 'next': page}
                self.assertContains(self.client.post(login, account, follow=True), 'neither a musician nor a band')
                self.assertContains(self.client.get(login, {'next': page}, follow=True), 'neither a musician nor a band')

    def test_the_pages_of_the_other_kind_of_account_lead_to_the_dashboard(self):
        for user, names in ((self.musician_user, BAND_PAGES), (self.band_user, MUSICIAN_PAGES)):
            self.client.force_login(user)
            for name in names:
                with self.subTest(name=name):
                    self.assertRedirects(self.client.get(reverse(f'gigs:{name}')), reverse('gigs:dashboard'))

    def test_an_account_without_a_profile_ends_on_a_page_that_says_so(self):
        for user in (User.objects.create_user('nobody'), User.objects.create_superuser('admin')):
            self.client.force_login(user)
            for name in ('home', 'dashboard', 'my_profile', *MUSICIAN_PAGES, *BAND_PAGES):
                with self.subTest(user=user, name=name):
                    response = self.client.get(reverse(f'gigs:{name}'), follow=True)
                    self.assertContains(response, 'neither a musician nor a band')
                    self.assertContains(response, f'<a class="btn" href="{reverse("gigs:gig_listings")}">')
            self.assertContains(self.client.get(reverse('gigs:my_reviews')), 'This account is neither.')


class EmptyPageTests(MyPagesTestCase):
    def test_each_says_what_will_be_there_and_where_to_start(self):
        Listing.objects.all().delete()
        for user, name, query, start in (
                (self.musician_user, 'dashboard', {}, 'gig_listings'), (self.musician_user, 'my_applications', {}, 'gig_listings'),
                (self.musician_user, 'my_bookmarks', {}, 'gig_listings'), (self.musician_user, 'my_inbox', {}, 'my_profile'),
                (self.musician_user, 'my_reviews', {}, 'gig_listings'),
                (self.musician_user, 'my_reviews', {'show': 'written'}, 'my_applications'),
                (self.band_user, 'dashboard', {}, 'create_gig'), (self.band_user, 'my_listings', {}, 'create_gig'),
                (self.band_user, 'my_reach_outs', {}, 'musicians_list'), (self.band_user, 'my_reviews', {}, 'my_listings'),
                (self.band_user, 'my_reviews', {'show': 'written'}, 'my_listings')):
            with self.subTest(user=user, name=name, query=query):
                empty = self.empty(self.html(name, user, **query))
                self.assertRegex(empty, r'shows? up here')
                self.assertIn(f'<a class="btn" href="{reverse(f"gigs:{start}")}">', empty)


class DashboardTests(MyPagesTestCase):
    def sections(self, html):
        return {title: self.titles(body) for title, body in re.findall(
            r'<section>\s*<h2 class="h2">([^<]*)</h2>(.*?)</section>', html, re.DOTALL)}

    def test_a_band_sees_the_gigs_with_waiting_applicants_first(self):
        busy, answered = self.add_gig('Busy', days=9), self.add_gig('Answered', days=3)
        past = self.add_gig('Past but waiting', days=-2)
        self.add_gig('Past', days=-3)
        for gig in (busy, past):
            self.apply(gig)
        self.apply(answered, Application.DECLINED)
        html = self.html('dashboard', self.band_user)
        self.assertEqual(list(self.sections(html).items()), [
            ('Waiting for your answer', ['Busy', 'Past but waiting']), ('Open gigs', ['Answered', 'Guitarist needed'])])
        self.assertIn(f'href="{reverse("gigs:my_listings")}?gig={busy.id}#gig-details"', html)
        self.assertEqual(self.labels(html)[:2], ['1 waiting', '1 waiting'])

    def test_a_musician_sees_answers_then_messages_then_what_is_pending(self):
        for title, days, status in (('Late yes', 9, 'Accepted'), ('Soon no', 1, 'Declined'), ('Soon yes', 2, 'Accepted'),
                                    ('Past yes', -1, 'Accepted'), ('Open', 3, 'Pending')):
            self.apply(self.add_gig(title, days), status)
        BandInterest.objects.create(band=self.band, musician=self.musician, message='Jam?')
        self.assertEqual(list(self.sections(self.html('dashboard')).items()), [
            ('Answers from bands', ['Soon yes', 'Late yes', 'Soon no']), ('Messages', ['Test Band']), ('Not answered yet', ['Open'])])

    def test_long_sections_are_cut_and_lead_to_the_whole_list(self):
        for number in range(6):
            self.apply(self.add_gig(f'Gig {number}', days=number))
        for user, name in ((self.band_user, 'my_listings'), (self.musician_user, 'my_applications')):
            html = self.html('dashboard', user)
            self.assertIn(f'<a class="link" href="{reverse(f"gigs:{name}")}">See all 6</a>', html)
            self.assertEqual(max(map(len, self.sections(html).values())), 5)

    def test_nobody_sees_the_gigs_applicants_or_messages_of_others(self):
        self.apply(self.listing)
        BandInterest.objects.create(band=self.band, musician=self.musician, message='Secret')
        other_band, other_musician = self.add_band('other band'), self.add_musician('other')
        for user in (other_band.user, other_musician.user):
            html = self.html('dashboard', user)
            for secret in ('Guitarist needed', 'Secret', 'Test Band'):
                self.assertNotIn(secret, html)


class MyApplicationsTests(MyPagesTestCase):
    def test_open_ones_first_with_the_answer_in_the_row(self):
        for title, days, status in (('Past', -1, 'Accepted'), ('No', 1, 'Declined'), ('Open', 1, 'Pending'), ('Yes', 8, 'Accepted'),
                                    ('Older', -5, 'Accepted')):
            self.apply(self.add_gig(title, days), status)
        html = self.html('my_applications')
        self.assertEqual(self.titles(html), ['Yes', 'Open', 'No', 'Past', 'Older'])
        self.assertEqual(self.labels(html), ['Accepted', 'Pending', 'Declined', 'Accepted', 'Accepted'])

    def test_the_answer_is_said_in_the_details_and_follows_the_band(self):
        application = self.apply(self.listing)
        for status, words in (('Pending', 'has not answered yet'), ('Accepted', 'The band accepted you.'), ('Declined', 'The band declined.')):
            Application.objects.filter(pk=application.pk).update(status=status)
            self.assertIn(words, self.details(self.html('my_applications')))
        self.assertNotIn('The band declined.', self.client.get(reverse('gigs:gig_detail', args=[self.listing.id])).content.decode())

    def test_a_withdrawn_gig_leaves_the_list_and_stays_open_beside_it(self):
        self.apply(self.listing)
        html = self.html('my_applications')
        self.assertIn('data-question="Withdraw your application for “Guitarist needed”?"', html)
        self.client.post(reverse('gigs:withdraw_gig', args=[self.listing.id]))
        html = self.html('my_applications', gig=self.listing.id)
        self.assertEqual(self.titles(html), [])
        self.assertIn('data-gig-action="apply"', self.details(html))
        self.assertNotIn('The band', self.details(html))

    def test_withdrawing_from_a_closed_gig_says_that_there_is_no_way_back(self):
        self.apply(self.add_gig('Old', days=-1))
        self.assertIn('“Old”? Applications have closed, so you cannot apply again.', self.html('my_applications'))

    @override_settings(GOOGLE_MAPS_FRONTEND_KEY='test-key')
    def test_google_is_only_named_on_the_button_that_shows_a_map(self):
        for number in range(3):
            self.apply(self.add_gig(f'Gig {number}', latitude=1, longitude=2))
        html = self.html('my_applications')
        self.assertEqual(html.count('maps.googleapis.com'), 1)
        self.assertRegex(html, r'<button[^>]* data-show-map="https://maps\.googleapis\.com[^>]*>Show map</button>')
        self.assertRegex(html, r'<div class="gig-mini-map"[^>]* data-waits hidden>')

    def test_a_musician_does_not_see_the_applications_of_another(self):
        self.apply(self.listing, user=self.add_musician('other').user)
        self.assertEqual(self.titles(self.html('my_applications')), [])


class BookmarkTests(MyPagesTestCase):
    def test_open_ones_first_and_removing_one_can_be_undone_beside_the_list(self):
        for title, days in (('Past', -1), ('Later', 9), ('Sooner', 1)):
            self.add_gig(title, days).bookmarks.add(self.musician_user)
        html = self.html('my_bookmarks')
        self.assertEqual(self.titles(html), ['Sooner', 'Later', 'Past'])
        sooner = Listing.objects.get(title='Sooner')
        self.assertIn('data-gig-action="unsave"', self.details(html))
        self.client.post(reverse('gigs:unsave_gig', args=[sooner.id]))
        html = self.html('my_bookmarks', gig=sooner.id)
        self.assertEqual(self.titles(html), ['Later', 'Past'])
        self.assertIn('data-gig-action="save"', self.details(html))

    def test_one_musician_cannot_remove_the_bookmark_of_another(self):
        self.listing.bookmarks.add(self.musician_user)
        self.client.force_login(self.add_musician('other').user)
        self.client.post(reverse('gigs:unsave_gig', args=[self.listing.id]))
        self.assertIn(self.musician_user, self.listing.bookmarks.all())


class MyGigsTests(MyPagesTestCase):
    def buttons(self, html, application):
        return {action: attributes for action, attributes in re.findall(
            rf'<button[^>]* id="(accept|decline)-{application.id}"([^>]*)>', html)}

    def test_waiting_first_then_open_then_past(self):
        waiting = self.add_gig('Waiting', days=20)
        self.apply(waiting)
        self.add_gig('Past', days=-1)
        html = self.html('my_listings', self.band_user)
        self.assertEqual(self.titles(html), ['Waiting', 'Guitarist needed', 'Past'])
        self.assertIn(f'href="{reverse("gigs:my_listings")}?gig={waiting.id}#gig-details"', html)
        self.assertEqual(self.labels(html), ['1 waiting', '', ''])

    def test_applicants_stay_in_the_order_in_which_they_applied(self):
        people = [self.add_musician(name).user for name in ('zoe', 'ann', 'max')]
        applications = [self.apply(self.listing, user=user) for user in people]
        for _ in range(2):
            names = re.findall(r'<a class="link" href="/musicians/\d+/">(\w+)</a>', self.html('my_listings', self.band_user))
            self.assertEqual(names, ['zoe', 'ann', 'max'])
            Application.objects.filter(pk=applications[0].pk).update(status='Accepted')

    def test_the_button_of_the_given_answer_is_off_and_the_other_one_works(self):
        application = self.apply(self.listing)
        self.assertEqual(len(re.findall('data-url', ''.join(self.buttons(self.html('my_listings', self.band_user), application).values()))), 2)
        for given, status, other in (('accept', 'Accepted', 'decline'), ('decline', 'Declined', 'accept')):
            self.assertTrue(self.client.post(reverse(f'gigs:{given}_application', args=[application.id])).json()['success'])
            html = self.html('my_listings', self.band_user)
            buttons = self.buttons(html, application)
            self.assertIn(f'<b>{status}</b>', self.details(html))
            self.assertIn('aria-disabled="true"', buttons[given])
            self.assertNotIn('data-url', buttons[given])
            self.assertIn(f'data-url="{reverse(f"gigs:{other}_application", args=[application.id])}"', buttons[other])

    def test_the_question_before_a_delete_names_the_gig_and_what_goes_with_it(self):
        self.apply(self.listing, Application.ACCEPTED)
        self.apply(self.listing, user=self.add_musician('ann').user)
        Review.objects.create(reviewer=self.musician_user, reviewee=self.band_user, listing=self.listing, rating=4, comment='Fine')
        self.assertIn('data-question="Delete “Guitarist needed”? This also deletes 2 applications and 1 review. You cannot undo this."',
                      self.html('my_listings', self.band_user))
        self.client.post(reverse('gigs:delete_listing', args=[self.listing.id]))
        self.assertEqual((Listing.objects.count(), Application.objects.count(), Review.objects.count()), (0, 0, 0))

    def test_what_goes_with_a_gig_in_words(self):
        for counts, words in (((0, 0), ''), ((1, 0), 'This also deletes 1 application.'), ((0, 2), 'This also deletes 2 reviews.')):
            self.assertEqual(describe_loss(*counts), words)

    def test_a_band_cannot_open_or_change_the_gig_of_another(self):
        application = self.apply(self.listing)
        other = self.add_band('other')
        html = self.html('my_listings', other.user, gig=self.listing.id)
        self.assertIn('This gig is no longer there.', html)
        self.assertNotIn('Guitarist needed', html)
        for name, target in (('delete_listing', self.listing), ('accept_application', application), ('decline_application', application)):
            self.assertEqual(self.client.post(reverse(f'gigs:{name}', args=[target.id])).status_code, 404)
        self.client.force_login(self.musician_user)
        for name, target in (('delete_listing', self.listing), ('accept_application', application), ('decline_application', application)):
            self.assertEqual(self.client.post(reverse(f'gigs:{name}', args=[target.id])).status_code, 403)
        self.assertEqual(Application.objects.get().status, 'Pending')

    def test_an_applicant_without_a_profile_is_a_name_without_a_link(self):
        self.apply(self.listing, user=User.objects.create_user('ghost'))
        self.assertIn('<b>ghost</b>', self.html('my_listings', self.band_user))


class MessageTests(MyPagesTestCase):
    def send(self, band, musician, message='Hello'):
        return BandInterest.objects.create(band=band, musician=musician, message=message)

    def test_the_inbox_shows_whole_messages_newest_first(self):
        self.send(self.band, self.musician, 'First\n<b>line</b>')
        self.send(self.add_band('Zed'), self.musician, 'x' * 500)
        html = self.html('my_inbox')
        self.assertLess(html.index('x' * 500), html.index('First\n&lt;b&gt;line&lt;/b&gt;'))
        self.assertIn('data-question="Delete the message from Zed? You cannot undo this."', html)

    def test_only_the_receiver_can_read_and_delete_a_message(self):
        message = self.send(self.band, self.musician, 'Secret')
        address = reverse('gigs:delete_interest', args=[message.id])
        other = self.add_musician('other').user
        self.assertNotIn('Secret', self.html('my_inbox', other))
        for user in (other, self.band_user):
            self.client.force_login(user)
            self.assertEqual(self.client.post(address).status_code, 404)
        self.client.force_login(self.musician_user)
        self.assertTrue(self.client.post(address).json()['success'])
        self.assertFalse(BandInterest.objects.exists())

    def test_a_band_reads_what_it_sent_and_cannot_delete_it(self):
        self.send(self.band, self.musician, 'Jam?')
        self.send(self.add_band('other'), self.musician, 'Secret')
        html = self.html('my_reach_outs', self.band_user)
        self.assertIn('Jam?', html)
        self.assertIn(f'href="{reverse("gigs:musician_detail", args=[self.musician.id])}"', html)
        self.assertNotIn('Secret', html)
        self.assertNotIn('data-question', html)


class MyReviewsTests(MyPagesTestCase):
    def test_about_you_and_written_by_you(self):
        Review.objects.create(reviewer=self.musician_user, reviewee=self.band_user, listing=self.listing, rating=4, comment='Good band')
        Review.objects.create(reviewer=self.band_user, reviewee=self.musician_user, rating=2, comment='Late')
        for user, query, comment, other, person in (
                (self.musician_user, {}, 'Late', 'Good band', 'Test Band'),
                (self.musician_user, {'show': 'written'}, 'Good band', 'Late', 'Test Band, Guitarist needed'),
                (self.band_user, {}, 'Good band', 'Late', 'musicianuser, Guitarist needed'),
                (self.band_user, {'show': 'written'}, 'Late', 'Good band', 'musicianuser')):
            with self.subTest(user=user, query=query):
                html = self.html('my_reviews', user, **query)
                self.assertIn(f'<p>{comment}</p>', html)
                self.assertNotIn(other, html)
                self.assertIn(f'<small>{person}</small>', html)


class ManyRowsTests(MyPagesTestCase):
    def fill(self, amount):
        for number in range(amount):
            gig = self.add_gig(f'{LONG_NAME[:45]}{Listing.objects.count()}', days=number)
            gig.bookmarks.add(self.musician_user)
            self.apply(gig, Application.ACCEPTED)
            band = self.add_band(f'{LONG_NAME[:40]}{User.objects.count()}')
            BandInterest.objects.create(band=band, musician=self.musician, message='m')
            BandInterest.objects.create(band=self.band, musician=self.add_musician(f'm{User.objects.count()}'), message='m')
            Review.objects.create(reviewer=self.musician_user, reviewee=self.band_user, listing=gig, rating=4, comment='c')
            Review.objects.create(reviewer=band.user, reviewee=self.musician_user, rating=4, comment='c')

    def pages(self):
        return ((self.musician_user, 'my_applications', {}), (self.musician_user, 'my_bookmarks', {}), (self.musician_user, 'my_inbox', {}),
                (self.musician_user, 'my_reviews', {}), (self.musician_user, 'my_reviews', {'show': 'written'}),
                (self.band_user, 'my_listings', {}), (self.band_user, 'my_reach_outs', {}),
                (self.musician_user, 'dashboard', {}), (self.band_user, 'dashboard', {}))

    def test_more_rows_need_no_more_queries(self):
        self.fill(2)
        counts = []
        for user, name, query in self.pages():
            self.html(name, user, **query)
            with CaptureQueriesContext(connection) as queries:
                self.html(name, user, **query)
            counts.append(len(queries))
        self.fill(4)
        for (user, name, query), count in zip(self.pages(), counts):
            self.html(name, user, **query)
            with self.subTest(name=name, query=query), self.assertNumQueries(count):
                self.html(name, user, **query)

    def test_twenty_rows_a_page_and_the_rest_after_that(self):
        with mock.patch('gigs.pagination.LIST_PAGE_SIZE', 2):
            self.fill(3)
            for user, name, query in self.pages()[:7]:
                with self.subTest(name=name, query=query):
                    self.assertIn('Page 1 of 2', self.html(name, user, **query))
                    self.assertIn('Page 2 of 2', self.html(name, user, page=2, **query))
            self.assertIn('href="?show=written&amp;page=2"', self.html('my_reviews', show='written'))


class PostedGigTests(MyPagesTestCase):
    def test_a_posted_gig_can_be_opened_and_deleted_on_my_gigs(self):
        self.client.force_login(self.band_user)
        day = timezone.localdate() + datetime.timedelta(days=40)
        gig = {'title': 'Posted gig', 'req_instruments': 'Bass', 'date': str(day), 'venue': 'Brudenell', 'city': 'Leeds',
               'description': 'Two sets', 'is_urgent': 'on'}
        posted = self.client.post(reverse('gigs:create_gig_listing'), json.dumps(gig), content_type='application/json')
        self.assertTrue(posted.json()['success'])
        listing = Listing.objects.get(title='Posted gig')

        html = self.html('my_listings', self.band_user, gig=listing.id)
        self.assertIn('Posted gig', self.titles(html))
        details = self.details(html)
        for words in ('Posted gig', 'Brudenell, Leeds', f'{day.day} {day:%B}', 'Urgent', 'Bass', 'Two sets'):
            self.assertIn(words, details)

        self.assertTrue(self.client.post(reverse('gigs:delete_listing', args=[listing.id])).json()['success'])
        self.assertNotIn('Posted gig', self.titles(self.html('my_listings', self.band_user)))
