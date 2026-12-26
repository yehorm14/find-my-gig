"""What the pages tell users must match what is stored (audit of 2026-12-25)."""
import datetime
import json
from unittest import mock

from django.urls import reverse
from django.utils import timezone

from gigs.models import Application, Listing
from gigs.tests.test_views import ViewBaseTestCase


class SavedStateTests(ViewBaseTestCase):
    def post(self, name, payload, *args):
        return self.client.post(reverse(name, args=args), data=json.dumps(payload), content_type='application/json')

    def test_band_edit_without_name_fields_keeps_the_saved_names(self):
        self.band.user.first_name, self.band.user.last_name = 'Ada', 'Reid'
        self.band.user.save()
        self.client.login(username='banduser', password='pass123')
        response = self.post('gigs:update_profile', {'username': 'banduser', 'band_name': '', 'about': 'New bio'})
        self.assertTrue(response.json()['success'])
        self.band.user.refresh_from_db()
        self.assertEqual((self.band.user.first_name, self.band.user.last_name), ('Ada', 'Reid'))

    def test_names_can_still_be_cleared(self):
        self.band.user.first_name = 'Ada'
        self.band.user.save()
        self.client.login(username='banduser', password='pass123')
        self.post('gigs:update_profile', {'username': 'banduser', 'about': 'Bio', 'firstname': '', 'surname': ''})
        self.band.user.refresh_from_db()
        self.assertEqual(self.band.user.first_name, '')

    def test_keys_gigs_are_found_including_ones_saved_as_piano(self):
        future = timezone.localdate() + datetime.timedelta(days=5)
        for title, instrument in (('New keys gig', 'keys/synth'), ('Old piano gig', 'piano'), ('Drum gig', 'drums')):
            Listing.objects.create(band=self.band, title=title, req_instruments=instrument, deadline=future,
                                   is_urgent=False)
        response = self.client.get(reverse('gigs:gig_listings'), {'instrument': 'Keys/Synth'})
        self.assertContains(response, 'New keys gig')
        self.assertContains(response, 'Old piano gig')
        self.assertNotContains(response, 'Drum gig')

    def test_forms_offer_the_same_keys_choice_as_the_filter(self):
        self.musician.instruments = 'Keys/Synth'
        self.musician.save()
        self.client.login(username='musicianuser', password='pass123')
        self.assertContains(self.client.get(reverse('gigs:my_profile')), 'value="Keys/Synth" selected')
        self.client.login(username='banduser', password='pass123')
        self.assertContains(self.client.get(reverse('gigs:create_gig')), 'value="keys/synth"')

    def test_accepting_while_the_musician_withdraws_is_not_found(self):
        application = Application.objects.create(applicant=self.musician.user, listing=self.listing)
        self.client.login(username='banduser', password='pass123')
        real_get = Application.objects.get

        def get_then_withdraw(*args, **kwargs):
            found = real_get(*args, **kwargs)
            Application.objects.filter(id=found.id).delete()
            return found

        with mock.patch.object(Application.objects, 'get', side_effect=get_then_withdraw):
            response = self.post('gigs:accept_application', {}, application.id)
        self.assertEqual(response.status_code, 404)
        self.assertFalse(Application.objects.exists())

    def test_my_applications_does_not_reuse_the_gig_list_script(self):
        # gigs.js listens on #gigs-list, so reusing the id asked for confirmation twice.
        self.client.login(username='musicianuser', password='pass123')
        self.assertNotContains(self.client.get(reverse('gigs:my_applications')), 'id="gigs-list"')
