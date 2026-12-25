import json
from datetime import timedelta

from django.contrib.auth.models import User
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from gigs.models import Application, Band, Listing, Musician, Review


class ViewBaseTestCase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.band_user = User.objects.create_user(username="banduser", email="band@test.com", password="pass123")
        cls.musician_user = User.objects.create_user(username="musicianuser", email="musician@test.com", password="pass123")

        cls.band = Band.objects.create(user=cls.band_user, name="Test Band", location="Glasgow", bio="Band bio")
        cls.musician = Musician.objects.create(user=cls.musician_user, bio="Musician bio", age=21, instruments="Guitar", location="Glasgow")

        cls.listing = Listing.objects.create(
            band=cls.band, title="Guitarist needed", deadline=timezone.localdate() + timedelta(days=30),
            is_urgent=False, description="Need a guitarist", location="Glasgow", req_instruments="Guitar"
        )

class PublicViewTests(ViewBaseTestCase):
    def test_home_shows_an_open_gig_with_links_and_context(self):
        today = timezone.localdate()
        Listing.objects.create(
            band=self.band, title='Expired listing', deadline=today - timedelta(days=1),
            is_urgent=False, location='Paisley', req_instruments='Bass',
        )
        due_today = Listing.objects.create(
            band=self.band, title='Drummer for a Friday set', deadline=today,
            is_urgent=False, location='Glasgow', req_instruments='Drums',
        )

        response = self.client.get(reverse('gigs:home'))

        self.assertEqual(response.context['featured_gig'], due_today)
        self.assertContains(response, f'href="{reverse("gigs:gig_listings")}"')
        detail_url = reverse('gigs:gig_detail', args=[due_today.id])
        self.assertContains(response, f'<a class="home-gig-link" href="{detail_url}">{due_today.title}</a>', html=True)
        self.assertContains(response, due_today.band.name)
        self.assertContains(response, due_today.location)
        self.assertContains(response, due_today.req_instruments)
        self.assertContains(response, f'datetime="{today.isoformat()}"')
        self.assertNotContains(response, 'Expired listing')

    def test_home_keeps_browse_link_without_open_gigs(self):
        Listing.objects.filter(pk=self.listing.pk).update(deadline=timezone.localdate() - timedelta(days=1))

        response = self.client.get(reverse('gigs:home'))

        self.assertIsNone(response.context['featured_gig'])
        self.assertContains(response, 'No open gigs right now')
        self.assertNotContains(response, self.listing.title)
        self.assertContains(response, f'href="{reverse("gigs:gig_listings")}"')

    @override_settings(DEMO_MODE=True)
    def test_home_identifies_sample_gig_and_keeps_both_demo_roles(self):
        response = self.client.get(reverse('gigs:home'))

        self.assertContains(response, 'Sample gig')
        for role in ('musician', 'band'):
            self.assertContains(response, f'action="{reverse("gigs:demo_start", args=[role])}"')

    def test_home_keeps_account_links_in_normal_mode(self):
        response = self.client.get(reverse('gigs:home'))

        self.assertContains(response, f'href="{reverse("gigs:login")}"')
        self.assertContains(response, f'href="{reverse("gigs:signup")}"')
        self.assertNotContains(response, 'Sample gig')

    def test_home_redirects_signed_in_users_to_dashboard(self):
        self.client.force_login(self.musician_user)
        self.assertRedirects(self.client.get(reverse('gigs:home')), reverse('gigs:dashboard'))

    def test_gig_detail_invalid_id_returns_404(self):
        """EDGE CASE: Looking up a gig that does not exist"""
        response = self.client.get(reverse('gigs:gig_detail', args=[999999]))
        self.assertEqual(response.status_code, 404)

class FilterTests(ViewBaseTestCase):
    def test_filter_gigs_by_instrument_match(self):
        """EDGE CASE: Using the search filter should return matching gigs"""
        response = self.client.get(reverse('gigs:gig_listings'), {'instrument': 'Guitar'})
        self.assertEqual(response.status_code, 200)
        self.assertIn(self.listing, response.context['gigs'])

    def test_filter_gigs_by_instrument_no_match(self):
        """EDGE CASE: Using the search filter should exclude non-matching gigs"""
        response = self.client.get(reverse('gigs:gig_listings'), {'instrument': 'Drums'})
        self.assertEqual(response.status_code, 200)
        self.assertNotIn(self.listing, response.context['gigs'])

class AjaxActionTests(ViewBaseTestCase):
    def setUp(self):
        self.client.login(username='musicianuser', password='pass123')

    def test_apply_for_gig_success(self):
        response = self.client.post(reverse('gigs:apply_gig', args=[self.listing.id]))
        self.assertEqual(response.json()['success'], True)
        self.assertTrue(Application.objects.filter(applicant=self.musician_user, listing=self.listing).exists())

    def test_duplicate_application_blocked(self):
        """EDGE CASE: Spamming the apply button should return an error"""
        Application.objects.create(applicant=self.musician_user, listing=self.listing)
        response = self.client.post(reverse('gigs:apply_gig', args=[self.listing.id]))
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()['success'], False)
        self.assertEqual(response.json()['error'], 'already_applied')

    def test_invalid_http_method_blocked(self):
        """EDGE CASE: Sending a GET request to an AJAX POST endpoint"""
        response = self.client.get(reverse('gigs:apply_gig', args=[self.listing.id]))
        self.assertEqual(response.status_code, 405)
        self.assertEqual(response.json()['success'], False)
        self.assertEqual(response.json()['error'], 'Invalid request')

    def test_save_gig_bookmark(self):
        response = self.client.post(reverse('gigs:save_gig', args=[self.listing.id]))
        self.assertEqual(response.json()['success'], True)
        self.assertTrue(self.listing.bookmarks.filter(id=self.musician_user.id).exists())

class ReviewViewTests(ViewBaseTestCase):
    def setUp(self):
        self.client.login(username='musicianuser', password='pass123')

    def test_submit_valid_review(self):
        Application.objects.create(applicant=self.musician_user, listing=self.listing,
                                   status=Application.ACCEPTED)
        response = self.client.post(reverse('gigs:submit_review', args=[self.listing.id]), data={
            'rating': '5',
            'comment': 'Awesome band!'
        })
        self.assertEqual(response.status_code, 302) 
        self.assertTrue(Review.objects.filter(reviewer=self.musician_user, listing=self.listing).exists())

    def test_review_refused_until_application_accepted(self):
        Application.objects.create(applicant=self.musician_user, listing=self.listing)
        response = self.client.post(reverse('gigs:submit_review', args=[self.listing.id]), data={
            'rating': '5', 'comment': 'Awesome band!'})
        self.assertEqual(response.status_code, 302)
        self.assertFalse(Review.objects.exists())

    def test_duplicate_review_blocked(self):
        """EDGE CASE: Submitting two reviews for the exact same gig is forbidden"""
        Review.objects.create(reviewer=self.musician_user, reviewee=self.band_user, listing=self.listing, rating=4, comment="Good")
        
        response = self.client.post(reverse('gigs:submit_review', args=[self.listing.id]), data={
            'rating': '5',
            'comment': 'I am trying to review them again!'
        })
        
        self.assertEqual(response.status_code, 302)
        self.assertEqual(Review.objects.filter(reviewer=self.musician_user, listing=self.listing).count(), 1)


class SecurityViewTests(TestCase):
    """EDGE CASE: Verifying that unauthenticated users are blocked from protected views."""
    
    @classmethod
    def setUpTestData(cls):
        cls.band_user = User.objects.create_user(username="secureband", email="band@test.com", password="pass")
        cls.band = Band.objects.create(user=cls.band_user, name="Secure Band", location="Glasgow")
        cls.listing = Listing.objects.create(
            band=cls.band, title="Gig", deadline=timezone.localdate() + timedelta(days=30),
            is_urgent=False,
            description="Desc", location="Glasgow", req_instruments="Guitar"
        )

    def test_dashboard_requires_login(self):
        """EDGE CASE: Anonymous user trying to access the dashboard"""
        response = self.client.get(reverse('gigs:dashboard'))
        self.assertEqual(response.status_code, 302)
        self.assertTrue(response.url.startswith(reverse('gigs:login')))

    def test_create_gig_requires_login(self):
        """EDGE CASE: Anonymous user trying to load the create gig form"""
        response = self.client.get(reverse('gigs:create_gig'))
        self.assertEqual(response.status_code, 302)

    def test_submit_review_requires_login(self):
        """EDGE CASE: Anonymous user trying to submit a review directly via URL"""
        response = self.client.post(reverse('gigs:submit_review', args=[self.listing.id]), data={
            'rating': '5',
            'comment': 'Hacked review!'
        })
        self.assertEqual(response.status_code, 302)
        self.assertFalse(Review.objects.exists())

    def test_ajax_apply_requires_login(self):
        """EDGE CASE: Anonymous user trying to hit the apply endpoint"""
        response = self.client.post(reverse('gigs:apply_gig', args=[self.listing.id]))
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.json()['success'], False)
        self.assertEqual(response.json()['error'], 'login_required')

class AccountManagementTests(TestCase):
    """EDGE CASE: Verifying that users can successfully register and update their profiles."""
    
    def test_signup_creates_musician_profile(self):
        """EDGE CASE: Submitting the signup form as a 'musician' should create both a User and a Musician."""
        data = {
            'username': 'new_drummer',
            'first_name': 'Test',       
            'last_name': 'Musician',    
            'email': 'drummer@test.com',
            'password1': 'SecurePassword123!',  
            'password2': 'SecurePassword123!',  
            'location': 'Glasgow',             
            'user_type': 'musician'
        }
        response = self.client.post(reverse('gigs:signup'), data=data)
        

        self.assertEqual(response.status_code, 302) 
        self.assertTrue(User.objects.filter(username='new_drummer').exists())
        self.assertTrue(Musician.objects.filter(user__username='new_drummer').exists())

    def test_signup_creates_band_profile(self):
        """EDGE CASE: Submitting the signup form as a 'band' should create both a User and a Band."""
        data = {
            'username': 'new_manager',
            'first_name': 'Test',       
            'last_name': 'Manager',     
            'email': 'manager@test.com',
            'password1': 'SecurePassword123!',
            'password2': 'SecurePassword123!',
            'location': 'Glasgow',
            'user_type': 'band',
            'band_name': 'The Rockers'
        }
        response = self.client.post(reverse('gigs:signup'), data=data)


        self.assertEqual(response.status_code, 302)
        self.assertTrue(Band.objects.filter(name='The Rockers').exists())


class DataDeletionTests(ViewBaseTestCase):
    """EDGE CASE: Verifying that users can safely delete their data without server crashes."""
    
    def test_withdraw_application(self):
        """EDGE CASE: Withdrawing an application should remove the database record."""
        self.client.login(username='musicianuser', password='pass123')
        Application.objects.create(applicant=self.musician_user, listing=self.listing)
        
      
        response = self.client.post(reverse('gigs:withdraw_gig', args=[self.listing.id]))
        self.assertEqual(response.json()['success'], True)
        self.assertFalse(Application.objects.filter(applicant=self.musician_user, listing=self.listing).exists())

    def test_delete_listing(self):
        """EDGE CASE: A band deleting their own listing."""
        self.client.login(username='banduser', password='pass123')
        
        response = self.client.post(reverse('gigs:delete_listing', args=[self.listing.id]))
        self.assertEqual(response.json()['success'], True)
        self.assertFalse(Listing.objects.filter(id=self.listing.id).exists())

class ApplicationDecisionTests(ViewBaseTestCase):
    """Bands accept or decline applications to their own listings (issue #12)."""

    def setUp(self):
        self.application = Application.objects.create(applicant=self.musician_user, listing=self.listing)
        self.other_band_user = User.objects.create_user(username="otherband", password="pass123")
        Band.objects.create(user=self.other_band_user, name="Other Band")

    def url(self, action, pk=None):
        return reverse(f'gigs:{action}_application', args=[pk or self.application.id])

    def status(self):
        self.application.refresh_from_db()
        return self.application.status

    def test_default_status_is_pending(self):
        self.assertEqual(self.status(), 'Pending')

    def test_owner_can_accept_and_decline(self):
        self.client.login(username='banduser', password='pass123')
        response = self.client.post(self.url('accept'))
        self.assertEqual(response.json(), {'success': True, 'status': 'Accepted'})
        self.assertEqual(self.status(), 'Accepted')
        response = self.client.post(self.url('decline'))
        self.assertEqual(response.json(), {'success': True, 'status': 'Declined'})
        self.assertEqual(self.status(), 'Declined')

    def test_other_band_cannot_change_status(self):
        self.client.login(username='otherband', password='pass123')
        for action in ('accept', 'decline'):
            response = self.client.post(self.url(action))
            self.assertEqual(response.status_code, 404)
            self.assertEqual(response.json(), {'success': False, 'error': 'not_found'})
            self.assertEqual(self.status(), 'Pending')

    def test_musician_cannot_change_status(self):
        self.client.login(username='musicianuser', password='pass123')
        for action in ('accept', 'decline'):
            response = self.client.post(self.url(action))
            self.assertEqual(response.status_code, 403)
            self.assertEqual(response.json(), {'success': False, 'error': 'not_a_band'})
            self.assertEqual(self.status(), 'Pending')

    def test_anonymous_cannot_change_status(self):
        for action in ('accept', 'decline'):
            response = self.client.post(self.url(action))
            self.assertEqual(response.status_code, 401)
            self.assertEqual(response.json(), {'success': False, 'error': 'login_required'})
            self.assertEqual(self.status(), 'Pending')

    def test_get_is_rejected_and_changes_nothing(self):
        self.client.login(username='banduser', password='pass123')
        response = self.client.get(self.url('accept'))
        self.assertEqual(response.status_code, 405)
        self.assertEqual(response.json()['error'], 'invalid_request')
        self.assertEqual(self.status(), 'Pending')

    def test_unknown_application_is_not_found(self):
        self.client.login(username='banduser', password='pass123')
        response = self.client.post(self.url('accept', 999999))
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json()['error'], 'not_found')

    def test_csrf_is_enforced(self):
        from django.test import Client
        client = Client(enforce_csrf_checks=True)
        client.login(username='banduser', password='pass123')
        self.assertEqual(client.post(self.url('accept')).status_code, 403)
        self.assertEqual(self.status(), 'Pending')

    def test_band_listings_page_shows_applicants_and_buttons(self):
        self.client.login(username='banduser', password='pass123')
        response = self.client.get(reverse('gigs:my_listings'))
        self.assertContains(response, 'accept-application-btn')
        self.assertContains(response, 'decline-application-btn')
        self.assertContains(response, 'musicianuser')

    def test_musician_sees_status_on_my_applications(self):
        self.client.login(username='musicianuser', password='pass123')
        self.assertContains(self.client.get(reverse('gigs:my_applications')), 'Status: Pending')
        Application.objects.update(status=Application.ACCEPTED)
        self.assertContains(self.client.get(reverse('gigs:my_applications')), 'Status: Accepted')
        Application.objects.update(status=Application.DECLINED)
        self.assertContains(self.client.get(reverse('gigs:my_applications')), 'Status: Declined')


class DateFilterTests(ViewBaseTestCase):
    def test_invalid_date_is_ignored(self):
        for bad in ('abc', '2026-13-45', '2026-02-30'):
            response = self.client.get(reverse('gigs:gig_listings'), {'date': bad})
            self.assertEqual(response.status_code, 200, bad)
            self.assertIn(self.listing, response.context['gigs'])
            self.assertEqual(response.context['selected_date'], '')

    def test_invalid_date_keeps_other_filters(self):
        response = self.client.get(reverse('gigs:gig_listings'), {'date': 'abc', 'instrument': 'Drums'})
        self.assertEqual(response.status_code, 200)
        self.assertNotIn(self.listing, response.context['gigs'])

    def test_valid_date_still_filters(self):
        day = self.listing.deadline
        match = self.client.get(reverse('gigs:gig_listings'), {'date': day.isoformat()})
        self.assertIn(self.listing, match.context['gigs'])
        self.assertEqual(match.context['selected_date'], day.isoformat())
        miss = self.client.get(reverse('gigs:gig_listings'), {'date': (day + timedelta(days=1)).isoformat()})
        self.assertNotIn(self.listing, miss.context['gigs'])


class BandApplyRestrictionTests(ViewBaseTestCase):
    """Band accounts must not be able to apply to gigs (issue #10)."""

    def setUp(self):
        self.other_band_user = User.objects.create_user(username="otherband", password="pass123")
        Band.objects.create(user=self.other_band_user, name="Other Band")

    def test_band_cannot_apply_to_other_bands_gig(self):
        self.client.login(username='otherband', password='pass123')
        response = self.client.post(reverse('gigs:apply_gig', args=[self.listing.id]))
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json(), {'success': False, 'error': 'not_a_musician'})
        self.assertFalse(Application.objects.filter(listing=self.listing).exists())

    def test_band_cannot_apply_to_own_gig(self):
        self.client.login(username='banduser', password='pass123')
        response = self.client.post(reverse('gigs:apply_gig', args=[self.listing.id]))
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json(), {'success': False, 'error': 'not_a_musician'})
        self.assertFalse(Application.objects.filter(listing=self.listing).exists())

    def test_musician_apply_and_withdraw_still_work(self):
        self.client.login(username='musicianuser', password='pass123')
        self.assertTrue(self.client.post(reverse('gigs:apply_gig', args=[self.listing.id])).json()['success'])
        self.assertTrue(Application.objects.filter(applicant=self.musician_user, listing=self.listing).exists())
        self.assertTrue(self.client.post(reverse('gigs:withdraw_gig', args=[self.listing.id])).json()['success'])
        self.assertFalse(Application.objects.filter(applicant=self.musician_user, listing=self.listing).exists())

    def test_apply_button_not_rendered_for_band(self):
        self.client.login(username='banduser', password='pass123')
        detail = self.client.get(reverse('gigs:gig_detail', args=[self.listing.id]))
        self.assertNotContains(detail, 'gig-detail-apply-btn')
        listings = self.client.get(reverse('gigs:gig_listings'))
        self.assertNotContains(listings, 'data-gig-id')

    def test_apply_button_rendered_for_musician(self):
        self.client.login(username='musicianuser', password='pass123')
        detail = self.client.get(reverse('gigs:gig_detail', args=[self.listing.id]))
        self.assertContains(detail, 'gig-detail-apply-btn')

    def test_account_owning_the_band_cannot_apply_even_with_musician_profile(self):
        Musician.objects.create(user=self.band_user)
        self.client.login(username='banduser', password='pass123')
        response = self.client.post(reverse('gigs:apply_gig', args=[self.listing.id]))
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json(), {'success': False, 'error': 'own_gig'})
        self.assertFalse(Application.objects.filter(listing=self.listing).exists())



class PastGigTests(ViewBaseTestCase):
    """Past gigs are hidden by default, cannot be posted and cannot be applied to (issue #16)."""

    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.past = Listing.objects.create(
            band=cls.band, title="Old gig", deadline=timezone.localdate() - timedelta(days=1),
            is_urgent=False, description="Gone", location="Glasgow", req_instruments="Guitar")
        cls.today = Listing.objects.create(
            band=cls.band, title="Today gig", deadline=timezone.localdate(),
            is_urgent=False, description="Now", location="Glasgow", req_instruments="Guitar")

    def test_past_gigs_hidden_by_default(self):
        gigs = self.client.get(reverse('gigs:gig_listings')).context['gigs']
        self.assertIn(self.listing, gigs)
        self.assertIn(self.today, gigs)
        self.assertNotIn(self.past, gigs)

    def test_past_gigs_shown_with_toggle(self):
        response = self.client.get(reverse('gigs:gig_listings'), {'show_past': '1'})
        self.assertIn(self.past, response.context['gigs'])
        self.assertTrue(response.context['show_past'])

    def test_posting_past_date_is_invalid_data(self):
        self.client.login(username='banduser', password='pass123')
        payload = {'title': 't', 'req_instruments': 'Guitar', 'description': 'd', 'location': 'Glasgow',
                   'date': str(timezone.localdate() - timedelta(days=1))}
        response = self.client.post(reverse('gigs:create_gig_listing'), data=json.dumps(payload),
                                    content_type='application/json')
        self.assertEqual(response.json(), {
            'success': False, 'error': 'invalid_data', 'message': 'The date cannot be in the past.'})
        self.assertFalse(Listing.objects.filter(title='t').exists())

    def test_posting_today_is_allowed(self):
        self.client.login(username='banduser', password='pass123')
        payload = {'title': 't', 'req_instruments': 'Guitar', 'description': 'd', 'location': 'Glasgow',
                   'date': str(timezone.localdate())}
        response = self.client.post(reverse('gigs:create_gig_listing'), data=json.dumps(payload),
                                    content_type='application/json')
        self.assertTrue(response.json()['success'])

    def test_applying_to_past_gig_refused(self):
        self.client.login(username='musicianuser', password='pass123')
        response = self.client.post(reverse('gigs:apply_gig', args=[self.past.id]))
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), {'success': False, 'error': 'deadline_passed'})
        self.assertFalse(Application.objects.filter(listing=self.past).exists())

    def test_applying_on_deadline_day_allowed(self):
        self.client.login(username='musicianuser', password='pass123')
        self.assertTrue(self.client.post(reverse('gigs:apply_gig', args=[self.today.id])).json()['success'])


class PaginationTests(ViewBaseTestCase):
    """Gig, musician and band lists show 20 per page and keep filters in page links."""

    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.deadline = timezone.localdate() + timedelta(days=14)
        for i in range(24):  # 25 gigs, 25 musicians, 25 bands in total
            Listing.objects.create(
                band=cls.band, title=f"Gig {i:02d}", deadline=cls.deadline,
                is_urgent=False, description="d", location="Glasgow", req_instruments="Guitar")
            user = User.objects.create_user(username=f"m{i:02d}", password="pass123")
            Musician.objects.create(user=user, bio="b", age=20, instruments="Guitar", location="Glasgow")
            buser = User.objects.create_user(username=f"b{i:02d}", password="pass123")
            Band.objects.create(user=buser, name=f"Band {i:02d}", location="Glasgow", bio="b")

    def test_page_boundaries(self):
        for name, key in [('gig_listings', 'gigs'), ('musicians_list', 'musicians'), ('bands_list', 'bands')]:
            with self.subTest(view=name):
                url = reverse(f'gigs:{name}')
                self.assertEqual(len(self.client.get(url).context[key]), 20)
                self.assertEqual(len(self.client.get(url, {'page': 2}).context[key]), 5)
                # Out-of-range and malformed pages fall back instead of erroring
                self.assertEqual(self.client.get(url, {'page': 99}).context[key].number, 2)
                self.assertEqual(self.client.get(url, {'page': 'abc'}).context[key].number, 1)

    def test_gig_page_links_keep_filters_and_sort(self):
        response = self.client.get(reverse('gigs:gig_listings'),
                                  {'instrument': 'Guitar', 'sort': 'name', 'date': self.deadline.isoformat(), 'show_past': '1'})
        self.assertEqual(len(response.context['gigs']), 20)
        self.assertContains(response, f'?instrument=Guitar&amp;sort=name&amp;date={self.deadline}&amp;show_past=1&amp;page=2')
        page2 = self.client.get(reverse('gigs:gig_listings'),
                                {'instrument': 'Guitar', 'sort': 'name', 'date': self.deadline.isoformat(), 'show_past': '1', 'page': 2})
        self.assertEqual(len(page2.context['gigs']), 4)
        self.assertContains(page2, f'instrument=Guitar&amp;sort=name&amp;date={self.deadline}&amp;show_past=1&amp;page=1')

    def test_musician_page_link_keeps_filter(self):
        response = self.client.get(reverse('gigs:musicians_list'), {'instrument': 'Guitar'})
        self.assertContains(response, '?instrument=Guitar&amp;page=2')

    def test_no_pagination_nav_when_one_page(self):
        response = self.client.get(reverse('gigs:gig_listings'), {'instrument': 'Drums'})
        self.assertNotContains(response, 'Page navigation')


class InputValidationTests(ViewBaseTestCase):
    """Issue #37: listing, reach-out and signup input stays within the model limits."""

    def post_listing(self, **overrides):
        payload = {'title': 'Drummer wanted', 'req_instruments': 'Drums', 'description': 'Weekly rehearsals',
                   'location': 'Glasgow', 'date': str(timezone.localdate() + timedelta(days=5))}
        payload.update(overrides)
        self.client.login(username='banduser', password='pass123')
        return self.client.post(reverse('gigs:create_gig_listing'), data=json.dumps(payload),
                                content_type='application/json')

    def test_valid_listing_is_created(self):
        self.assertTrue(self.post_listing().json()['success'])

    def test_each_over_long_listing_field_is_rejected(self):
        before = Listing.objects.count()
        for field, limit in (('title', 50), ('req_instruments', 100), ('location', 100), ('description', 1000)):
            with self.subTest(field=field):
                response = self.post_listing(**{field: 'x' * (limit + 1)})
                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.json()['error'], 'field_too_long')
                self.assertIn('at most', response.json()['message'])
        self.assertEqual(Listing.objects.count(), before)

    def test_listing_fields_at_the_limit_are_accepted(self):
        response = self.post_listing(title='x' * 50, description='y' * 1000)
        self.assertTrue(response.json()['success'])

    def test_listing_with_a_bad_date_is_invalid_data(self):
        response = self.post_listing(date='not-a-date')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()['error'], 'invalid_data')

    def test_listing_json_that_is_not_an_object_is_rejected(self):
        self.client.login(username='banduser', password='pass123')
        response = self.client.post(reverse('gigs:create_gig_listing'), data=json.dumps(['x']),
                                    content_type='application/json')
        self.assertEqual(response.status_code, 400)

    def test_over_long_reach_out_message_is_rejected(self):
        from gigs.models import BandInterest
        self.client.login(username='banduser', password='pass123')
        url = reverse('gigs:send_interest', args=[self.musician.id])
        response = self.client.post(url, data=json.dumps({'message': 'x' * 501}), content_type='application/json')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()['error'], 'message_too_long')
        self.assertFalse(BandInterest.objects.exists())
        response = self.client.post(url, data=json.dumps({'message': 'x' * 500}), content_type='application/json')
        self.assertTrue(response.json()['success'])

    def band_signup(self, band_name):
        return self.client.post(reverse('gigs:signup'), data={
            'username': 'new_band', 'email': 'nb@example.com', 'password1': 'SecurePassword123!',
            'password2': 'SecurePassword123!', 'user_type': 'band', 'band_name': band_name})

    def test_band_signup_needs_a_band_name(self):
        for name in ('', '   ', 'x' * 51):
            with self.subTest(name=name[:5]):
                response = self.band_signup(name)
                self.assertEqual(response.status_code, 200)
                self.assertContains(response, 'band or venue name')
                self.assertFalse(User.objects.filter(username='new_band').exists())

    def test_failed_band_signup_stays_a_band_signup(self):
        """A rejected band name re-renders with Band selected and the field shown, so a retry is not a musician signup."""
        response = self.band_signup('x' * 51)
        html = response.content.decode()
        self.assertRegex(html, r'id="radio-band" value="band"\s+checked')
        self.assertNotRegex(html, r'id="radio-musician" value="musician"\s+checked')
        self.assertIn('id="band-name-field" style="display: block;"', html)
        self.assertIn('maxlength="50"', html)
        self.assertIn('value="' + 'x' * 50 + '"', html)

    def test_signup_page_defaults_to_musician(self):
        html = self.client.get(reverse('gigs:signup')).content.decode()
        self.assertRegex(html, r'id="radio-musician" value="musician"\s+checked')
        self.assertIn('id="band-name-field" style="display: none;"', html)

    def test_band_signup_with_a_50_character_name_works(self):
        self.assertEqual(self.band_signup('x' * 50).status_code, 302)
        self.assertTrue(Band.objects.filter(user__username='new_band').exists())
class SubresourceIntegrityTests(ViewBaseTestCase):
    """Issue #43: every CDN asset carries integrity and crossorigin attributes."""

    def test_cdn_tags_have_integrity(self):
        import re
        from pathlib import Path

        from django.conf import settings
        tags = []
        for path in Path(settings.BASE_DIR, 'templates').rglob('*.html'):
            tags += re.findall(r'<(?:link|script)[^>]*https://cdn\.[^>]*>', path.read_text())
        self.assertTrue(tags)
        for tag in tags:
            with self.subTest(tag=tag[:80]):
                self.assertRegex(tag, r'integrity="sha384-[A-Za-z0-9+/=]{64}"')
                self.assertIn('crossorigin="anonymous"', tag)


class AnonymousJsonEndpointTests(ViewBaseTestCase):
    """Issue #39: logged-out calls to JSON endpoints get a JSON 401, not a login redirect."""

    def test_every_json_endpoint_answers_401_json(self):
        from gigs.models import BandInterest
        interest = BandInterest.objects.create(band=self.band, musician=self.musician, message='hi')
        application = Application.objects.create(applicant=self.musician_user, listing=self.listing)
        urls = [
            reverse('gigs:update_profile'),
            reverse('gigs:delete_account'),
            reverse('gigs:create_gig_listing'),
            reverse('gigs:delete_listing', args=[self.listing.id]),
            reverse('gigs:send_interest', args=[self.musician.id]),
            reverse('gigs:delete_interest', args=[interest.id]),
            reverse('gigs:accept_application', args=[application.id]),
            reverse('gigs:decline_application', args=[application.id]),
            reverse('gigs:apply_gig', args=[self.listing.id]),
            reverse('gigs:save_gig', args=[self.listing.id]),
        ]
        for url in urls:
            with self.subTest(url=url):
                response = self.client.post(url, data='{}', content_type='application/json')
                self.assertEqual(response.status_code, 401)
                self.assertEqual(response.json(), {'success': False, 'error': 'login_required'})
        self.assertTrue(Listing.objects.filter(id=self.listing.id).exists())
        self.assertTrue(BandInterest.objects.filter(id=interest.id).exists())
        self.assertEqual(User.objects.filter(id=self.band_user.id).count(), 1)
