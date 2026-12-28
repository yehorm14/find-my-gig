import datetime
from collections.abc import Iterable
from dataclasses import dataclass
from typing import NamedTuple

from django.contrib.auth.models import AnonymousUser, User
from django.db.models import Count, Q, QuerySet
from django.http import QueryDict
from django.utils import timezone

from gigs.models import Application, Listing


class InstrumentChoice(NamedTuple):
    value: str
    label: str
    matches: Q


def _names_any(*words: str) -> Q:
    named = Q()
    for word in words:
        named |= Q(req_instruments__icontains=word)
    return named


ALL_INSTRUMENTS = InstrumentChoice('', 'All', Q())
NAMED_INSTRUMENTS = (
    InstrumentChoice('Keys/Synth', 'Keys', _names_any('keys', 'keyboard', 'synth', 'piano')),
    InstrumentChoice('Bass', 'Bass', _names_any('bass')),
    InstrumentChoice('Vocals', 'Vocals', _names_any('vocal', 'singer')),
    InstrumentChoice('Drums', 'Drums', _names_any('drum')),
    InstrumentChoice('Guitar', 'Guitar', _names_any('guitar')),
)


def _none_of(choices: Iterable[InstrumentChoice]) -> Q:
    unnamed = Q()
    for choice in choices:
        unnamed &= ~choice.matches
    return unnamed


INSTRUMENT_CHOICES = (
    ALL_INSTRUMENTS, *NAMED_INSTRUMENTS, InstrumentChoice('Other', 'Other', _none_of(NAMED_INSTRUMENTS)),
)

UNDECIDED_LOCATION = 'tbc'


@dataclass(frozen=True)
class GigFilters:
    """The filters of the gig list, read from its address. Unusable values count as not given."""
    instrument: InstrumentChoice
    deadline: datetime.date | None
    city: str
    urgent: bool
    only_for_musician: User | None
    show_past: bool


def read_gig_filters(params: QueryDict, user: User | AnonymousUser) -> GigFilters:
    return GigFilters(
        instrument=_instrument_choice(params.get('instrument', '')),
        deadline=_date_or_none(params.get('date', '')),
        city=params.get('city', '').strip(),
        urgent=params.get('urgent') == '1',
        only_for_musician=_musician_or_none(user) if params.get('yours') == '1' else None,
        show_past=params.get('show_past') == '1',
    )


def _musician_or_none(user: User | AnonymousUser) -> User | None:
    return user if isinstance(user, User) and hasattr(user, 'musician') else None


def _instrument_choice(text: str) -> InstrumentChoice:
    wanted = text.strip().casefold()
    for choice in INSTRUMENT_CHOICES:
        if wanted in (choice.value.casefold(), choice.label.casefold()):
            return choice
    return ALL_INSTRUMENTS


def _date_or_none(text: str) -> datetime.date | None:
    try:
        return datetime.date.fromisoformat(text)
    except ValueError:
        return None


def open_gigs() -> QuerySet[Listing]:
    return Listing.objects.filter(deadline__gte=timezone.localdate())


def gigs_for_any_instrument(filters: GigFilters) -> QuerySet[Listing]:
    """The gigs that pass every filter except the instrument."""
    gigs = Listing.objects.all() if filters.show_past else open_gigs()
    if filters.deadline:
        gigs = gigs.filter(deadline=filters.deadline)
    if filters.urgent:
        gigs = gigs.filter(is_urgent=True)
    if filters.city:
        gigs = gigs.filter(location__in=_locations_in(filters.city, gigs))
    if filters.only_for_musician:
        applied = Application.objects.filter(applicant=filters.only_for_musician).values('listing_id')
        bookmarked = filters.only_for_musician.saved_gigs.values('pk')
        gigs = gigs.filter(Q(pk__in=applied) | Q(pk__in=bookmarked))
    return gigs


def count_by_instrument(gigs: QuerySet[Listing]) -> list[dict[str, str | int]]:
    """Every instrument choice with the number of these gigs it shows, in display order."""
    counts = gigs.aggregate(**{
        choice.label: Count('pk', filter=choice.matches) for choice in INSTRUMENT_CHOICES})
    return [{'value': choice.value, 'label': choice.label, 'count': counts[choice.label]}
            for choice in INSTRUMENT_CHOICES]


def city_of(location: str) -> str | None:
    """The city in "Venue, City" or "City", or None when the text does not end in one."""
    last_part = location.rpartition(',')[2].strip()
    has_digit = any(character.isdigit() for character in last_part)
    if not last_part or has_digit or last_part.casefold() == UNDECIDED_LOCATION:
        return None
    return last_part


def _locations_in(city: str, gigs: QuerySet[Listing]) -> list[str]:
    locations = gigs.order_by().values_list('location', flat=True).distinct()
    return [location for location in locations if (city_of(location) or '').casefold() == city.casefold()]


def cities_with_open_gigs() -> list[str]:
    """One spelling of each city, that of the gig posted first."""
    spellings: dict[str, str] = {}
    for location in open_gigs().order_by('id').values_list('location', flat=True):
        city = city_of(location)
        if city:
            spellings.setdefault(city.casefold(), city)
    return sorted(spellings.values(), key=str.casefold)


def spelled_like_choice(city: str, choices: Iterable[str]) -> str:
    return next((choice for choice in choices if choice.casefold() == city.casefold()), city)
