import random
from datetime import timedelta
from urllib.parse import parse_qs

from django.contrib.auth.models import User
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from gigs.models import Application, Band, Listing, Musician

CHOICE_VALUES = ['', 'Keys/Synth', 'Bass', 'Vocals', 'Drums', 'Guitar', 'Other']

FOUND_BY = {
    'Guitar': {'Guitar'},
    'guitar': {'Guitar'},
    'Bass': {'Bass'},
    'drums': {'Drums'},
    'Drummer': {'Drums'},
    'vocals': {'Vocals'},
    'Lead singer': {'Vocals'},
    'Keys/Synth': {'Keys/Synth'},
    'keys/synth': {'Keys/Synth'},
    'Keys': {'Keys/Synth'},
    'piano': {'Keys/Synth'},
    'Guitar, vocals': {'Guitar', 'Vocals'},
    'Drums and violin': {'Drums'},
    'other': {'Other'},
    'Violin': {'Other'},
    'Ténor sax': {'Other'},
    '': {'Other'},
}

CITY_OF = {
    "King Tut's Wah Wah Hut, Glasgow": 'Glasgow',
    'Glasgow': 'Glasgow',
    ' SWG3 ,glasgow ': 'Glasgow',
    'The Cavern Club, Liverpool': 'Liverpool',
    'Upstairs, The Cluny, Newcastle': 'Newcastle',
    'Café, Orléans': 'Orléans',
    'TBC': None,
    'Venue, TBC': None,
    '12 High Street': None,
    'The Fleece,': None,
    ',': None,
    '': None,
}


class GigFilterTestCase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.today = timezone.localdate()
        cls.band_user = User.objects.create_user(username='band')
        cls.band = Band.objects.create(user=cls.band_user, name='Band', location='Glasgow', bio='b')
        cls.musician_user = User.objects.create_user(username='musician')
        Musician.objects.create(user=cls.musician_user, bio='b', instruments='Bass', location='Glasgow')

    def add_gig(self, **fields):
        defaults = {
            'band': self.band, 'title': 'Gig', 'req_instruments': 'Guitar', 'location': 'Glasgow',
            'is_urgent': False, 'deadline': self.today + timedelta(days=5),
        }
        return Listing.objects.create(**{**defaults, **fields})

    def open_page(self, **query):
        response = self.client.get(reverse('gigs:gig_listings'), query)
        self.assertEqual(response.status_code, 200)
        return response

    def ids_on_all_pages(self, **query):
        first = self.open_page(**query).context['page_obj']
        pages = [first] + [self.open_page(**query, page=number).context['page_obj']
                           for number in range(2, first.paginator.num_pages + 1)]
        return [gig.id for page in pages for gig in page]

    def counts(self, **query):
        return {choice['value']: choice['count'] for choice in self.open_page(**query).context['instrument_choices']}


class GeneratedGigsTests(GigFilterTestCase):
    """The rules hold for any mix of gigs and filters."""

    def add_random_gigs(self, rng):
        Listing.objects.all().delete()
        Listing.objects.bulk_create([
            Listing(band=self.band, title=f'Gig {number}', req_instruments=rng.choice(list(FOUND_BY)),
                    location=rng.choice(list(CITY_OF)), is_urgent=rng.random() < 0.5,
                    deadline=self.today + timedelta(days=rng.randint(-2, 3)))
            for number in range(rng.randint(0, 90))])
        gigs = list(Listing.objects.all())
        applied = [gig for gig in gigs if rng.random() < 0.4]
        saved = [gig for gig in gigs if rng.random() < 0.4]
        Application.objects.bulk_create([Application(applicant=self.musician_user, listing=gig) for gig in applied])
        Application.objects.bulk_create([Application(applicant=self.band_user, listing=gig) for gig in gigs])
        self.musician_user.saved_gigs.set(saved)
        return gigs, {gig.id for gig in applied + saved}

    def random_query(self, rng):
        options = {
            'show_past': '1', 'urgent': '1', 'yours': '1',
            'city': rng.choice(['Glasgow', 'glasgow', 'Liverpool', 'Orléans', 'Atlantis', 'TBC']),
            'date': (self.today + timedelta(days=rng.randint(-1, 2))).isoformat(),
            'sort': 'name',
        }
        return {name: value for name, value in options.items() if rng.random() < 0.35}

    def expected_ids(self, gigs, yours, query, instrument, is_musician):
        def shown(gig):
            city = CITY_OF[gig.location]
            return (
                ('show_past' in query or gig.deadline >= self.today)
                and ('urgent' not in query or gig.is_urgent)
                and ('yours' not in query or not is_musician or gig.id in yours)
                and ('city' not in query or (city or '').lower() == query['city'].lower())
                and ('date' not in query or gig.deadline.isoformat() == query['date'])
                and (not instrument or instrument in FOUND_BY[gig.req_instruments])
            )
        return {gig.id for gig in gigs if shown(gig)}

    def test_every_count_equals_the_gigs_that_choice_shows(self):
        for seed in range(12):
            rng = random.Random(seed)
            gigs, yours = self.add_random_gigs(rng)
            for user in (None, self.band_user, self.musician_user):
                self.client.logout()
                if user:
                    self.client.force_login(user)
                query = self.random_query(rng)
                counts = self.counts(**query, instrument=rng.choice(CHOICE_VALUES))
                self.assertEqual(list(counts), CHOICE_VALUES)
                for instrument in CHOICE_VALUES:
                    with self.subTest(seed=seed, user=user, query=query, instrument=instrument):
                        ids = self.ids_on_all_pages(**query, instrument=instrument)
                        expected = self.expected_ids(gigs, yours, query, instrument, user == self.musician_user)
                        self.assertEqual(len(ids), len(set(ids)))
                        self.assertEqual(set(ids), expected)
                        self.assertEqual(counts[instrument], len(ids))


class InstrumentTests(GigFilterTestCase):
    def test_choices_come_in_the_order_of_the_slide(self):
        labels = [choice['label'] for choice in self.open_page().context['instrument_choices']]
        self.assertEqual(labels, ['All', 'Keys', 'Bass', 'Vocals', 'Drums', 'Guitar', 'Other'])

    def test_other_finds_a_violin_gig(self):
        violin = self.add_gig(req_instruments='Violin')
        self.add_gig(req_instruments='Guitar')
        self.assertEqual(self.ids_on_all_pages(instrument='Other'), [violin.id])

    def test_a_gig_naming_two_instruments_counts_for_both_and_once_for_all(self):
        self.add_gig(req_instruments='Guitar, vocals')
        counts = self.counts()
        self.assertEqual((counts[''], counts['Guitar'], counts['Vocals'], counts['Other']), (1, 1, 1, 0))

    def test_value_and_label_are_accepted_in_any_case(self):
        for text, value in (('keys', 'Keys/Synth'), ('KEYS/SYNTH', 'Keys/Synth'), ('guitar', 'Guitar'), ('All', '')):
            with self.subTest(text=text):
                self.assertEqual(self.open_page(instrument=text).context['selected_instrument'], value)

    def test_counting_does_not_take_a_query_for_each_choice(self):
        self.add_gig()
        with self.assertNumQueries(5):
            self.open_page()


class CityTests(GigFilterTestCase):
    def test_choices_are_the_cities_of_open_gigs(self):
        for location in CITY_OF:
            self.add_gig(location=location)
        self.add_gig(location='Rock City, Nottingham', deadline=self.today - timedelta(days=1))
        self.assertEqual(self.open_page(show_past='1').context['cities'],
                         ['Glasgow', 'Liverpool', 'Newcastle', 'Orléans'])

    def test_selected_city_is_spelled_like_its_choice(self):
        self.add_gig(location='SWG3, Glasgow')
        self.assertEqual(self.open_page(city=' glasgow ').context['selected_city'], 'Glasgow')

    def test_a_city_without_open_gigs_shows_an_empty_list(self):
        self.add_gig(location='Glasgow')
        self.assertEqual(self.ids_on_all_pages(city='Leeds'), [])


class YoursTests(GigFilterTestCase):
    def test_a_gig_both_applied_to_and_bookmarked_is_shown_once(self):
        gig = self.add_gig()
        self.add_gig()
        Application.objects.create(applicant=self.musician_user, listing=gig)
        self.musician_user.saved_gigs.add(gig)
        self.client.force_login(self.musician_user)
        self.assertEqual(self.ids_on_all_pages(yours='1'), [gig.id])
        self.assertTrue(self.open_page(yours='1').context['yours'])

    def test_yours_is_off_for_bands_and_visitors(self):
        self.add_gig()
        self.assertFalse(self.open_page(yours='1').context['yours'])
        self.client.force_login(self.band_user)
        self.assertFalse(self.open_page(yours='1').context['yours'])
        self.assertEqual(len(self.ids_on_all_pages(yours='1')), 1)


class AddressTests(GigFilterTestCase):
    def test_page_links_keep_all_filters(self):
        for _ in range(21):
            gig = self.add_gig(is_urgent=True, location='Café, Orléans')
            self.musician_user.saved_gigs.add(gig)
        self.client.force_login(self.musician_user)
        query = {'instrument': 'Guitar', 'city': 'Orléans', 'urgent': '1', 'yours': '1', 'show_past': '1',
                 'sort': 'name', 'date': gig.deadline.isoformat()}
        response = self.open_page(**query)
        page_query = response.context['page_query']
        self.assertEqual(parse_qs(page_query), {name: [value] for name, value in query.items()})
        self.assertContains(response, f'?{page_query}&page=2'.replace('&', '&amp;'))
        self.assertEqual(len(self.open_page(**query, page='2').context['page_obj']), 1)

    def test_malformed_and_unknown_values_never_cause_an_error(self):
        self.add_gig()
        bad_values = ['', ' ', '0', 'true', 'nonsense', '%', "'; --", '\x00', 'é' * 60000, '[]', '🎸']
        for user in (None, self.musician_user):
            if user:
                self.client.force_login(user)
            for name in ('instrument', 'city', 'urgent', 'yours', 'show_past', 'date', 'sort', 'page'):
                for value in bad_values:
                    with self.subTest(user=user, name=name, value=value[:20]):
                        self.open_page(**{name: value})

    def test_unknown_values_other_than_a_city_are_ignored(self):
        self.add_gig()
        for name in ('instrument', 'urgent', 'yours', 'show_past', 'date'):
            with self.subTest(name=name):
                self.assertEqual(len(self.ids_on_all_pages(**{name: 'nonsense'})), 1)
        self.assertEqual(self.open_page(instrument='nonsense').context['selected_instrument'], '')
