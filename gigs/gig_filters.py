import datetime
from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any, NamedTuple

from django.contrib.auth.models import AnonymousUser, User
from django.db.models import Case, Count, OuterRef, Q, QuerySet, Subquery, When
from django.http import QueryDict
from django.utils import timezone
from django.utils.dateformat import format as format_date

from gigs.models import Application, Band, Listing


class InstrumentChoice(NamedTuple):
    value: str
    label: str
    matches: Q
    needed: str
    kind: str


def _names_any(*words: str) -> Q:
    named = Q()
    for word in words:
        named |= Q(req_instruments__icontains=word)
    return named


ALL_INSTRUMENTS = InstrumentChoice('', 'All', Q(), 'a player', '')
NAMED_INSTRUMENTS = (
    InstrumentChoice('Keys/Synth', 'Keys', _names_any('keys', 'keyboard', 'synth', 'piano'), 'a keys player', 'keys player '),
    InstrumentChoice('Bass', 'Bass', _names_any('bass'), 'a bassist', 'bassist '),
    InstrumentChoice('Vocals', 'Vocals', _names_any('vocal', 'singer'), 'a singer', 'singer '),
    InstrumentChoice('Drums', 'Drums', _names_any('drum'), 'a drummer', 'drummer '),
    InstrumentChoice('Guitar', 'Guitar', _names_any('guitar'), 'a guitarist', 'guitarist '),
)


def _none_of(choices: Iterable[InstrumentChoice]) -> Q:
    unnamed = Q()
    for choice in choices:
        unnamed &= ~choice.matches
    return unnamed


OTHER_INSTRUMENT = InstrumentChoice('Other', 'Other', _none_of(NAMED_INSTRUMENTS), 'another instrument', 'other ')
INSTRUMENTS_TO_PLAY = (*NAMED_INSTRUMENTS, OTHER_INSTRUMENT)
INSTRUMENT_CHOICES = (ALL_INSTRUMENTS, *INSTRUMENTS_TO_PLAY)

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


NO_FILTERS = GigFilters(
    instrument=ALL_INSTRUMENTS, deadline=None, city='', urgent=False, only_for_musician=None, show_past=False)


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


def saved_gigs(user: User) -> QuerySet[Listing]:
    """The gigs this user bookmarked, open ones first and the soonest on top."""
    return user.saved_gigs.select_related('band').order_by(*_open_and_soonest_first())


def applied_gigs(user: User) -> QuerySet[Any]:
    """The gigs this user applied for, with the status as answer: open ones first, and of those the accepted ones."""
    answer = Application.objects.filter(applicant=user, listing=OuterRef('pk')).values('status')
    by_answer = Case(When(answer=Application.ACCEPTED, then=0), When(answer=Application.PENDING, then=1), default=2)
    is_past, soonest, *latest = _open_and_soonest_first()
    return Listing.objects.annotate(answer=Subquery(answer)).filter(answer__isnull=False).select_related(
        'band').order_by(is_past, by_answer, soonest, *latest)


def gigs_of(band: Band) -> QuerySet[Any]:
    """The gigs of a band with the number of applicants waiting for an answer. Those with any come first."""
    waiting = Count('applications_received', filter=Q(applications_received__status=Application.PENDING))
    return Listing.objects.filter(band=band).annotate(waiting=waiting).select_related('band').order_by(
        Case(When(waiting__gt=0, then=0), default=1), *_open_and_soonest_first())


def _open_and_soonest_first() -> tuple[Case, Case, str, str]:
    is_open = Q(deadline__gte=timezone.localdate())
    return Case(When(is_open, then=0), default=1), Case(When(is_open, then='deadline')), '-deadline', 'id'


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


def describe_gigs(filters: GigFilters, city: str, count: int) -> str:
    """The heading of the list, such as "6 gigs need a drummer in Leeds"."""
    amount = f'{count or "No"} {"urgent " if filters.urgent else ""}'
    place = f' in {city}' if city else ''
    if filters.only_for_musician:
        return f'{amount}{filters.instrument.kind}{"gig" if count == 1 else "gigs"}{place} saved or applied for'
    if filters.show_past:
        return f'{amount}{"gig" if count == 1 else "gigs"} for {filters.instrument.needed}{place}, past ones included'
    return f'{amount}{"gig needs" if count == 1 else "gigs need"} {filters.instrument.needed}{place}'


def describe_deadline(deadline: datetime.date, today: datetime.date) -> str:
    """When a gig closes, with the year only where the day alone could mean another one."""
    days_left = (deadline - today).days
    if days_left in (0, 1):
        return 'Closes today' if days_left == 0 else 'Closes tomorrow'
    day = _day_with_year_if_needed(deadline, today, 'j M')
    return f'{"By" if days_left > 0 else "Closed"} {day}'


def describe_closing_day(deadline: datetime.date, today: datetime.date) -> str:
    return _day_with_year_if_needed(deadline, today, 'D j F')


def _day_with_year_if_needed(day: datetime.date, today: datetime.date, day_format: str) -> str:
    return format_date(day, day_format if abs((day - today).days) < 365 else f'{day_format} Y')


def describe_applicants(count: int, includes_you: bool) -> str:
    if not count:
        return 'Nobody yet'
    if not includes_you:
        return f'{count} musician{"" if count == 1 else "s"}'
    return 'Just you' if count == 1 else f'You and {count - 1} other{"" if count == 2 else "s"}'


ANSWERS = {
    Application.PENDING: 'You applied. The band has not answered yet.',
    Application.ACCEPTED: 'The band accepted you.',
    Application.DECLINED: 'The band declined.',
}


def describe_loss(applications: int, reviews: int) -> str:
    """What is deleted together with a gig, or nothing when it is only the gig."""
    parts = [f'{count} {word}{"" if count == 1 else "s"}'
             for count, word in ((applications, 'application'), (reviews, 'review')) if count]
    return f'This also deletes {" and ".join(parts)}.' if parts else ''


class GigRow(NamedTuple):
    """One gig as the list shows it to this user."""
    gig: Listing
    place: str
    closing: str
    is_applied: bool
    is_saved: bool


def rows_for(gigs: Iterable[Listing], user: User | AnonymousUser) -> list[GigRow]:
    shown = list(gigs)
    today = timezone.localdate()
    applied: set[int] = set()
    saved: set[int] = set()
    if isinstance(user, User):
        applied = set(Application.objects.filter(applicant=user, listing__in=shown).values_list('listing_id', flat=True))
        saved = set(user.saved_gigs.filter(pk__in=[gig.pk for gig in shown]).values_list('pk', flat=True))
    return [GigRow(
        gig=gig,
        place=city_of(gig.location) or gig.location.strip(),
        closing=describe_deadline(gig.deadline, today),
        is_applied=gig.pk in applied,
        is_saved=gig.pk in saved,
    ) for gig in shown]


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
