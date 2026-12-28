from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404, redirect, render

from gigs.forms import (
    INTEREST_MESSAGE_MAX_LENGTH,
    AccountEditForm,
    BandEditForm,
    MusicianEditForm,
    is_web_link,
)
from gigs.gig_filters import INSTRUMENTS_TO_PLAY, open_gigs, rows_for, spelled_like_choice
from gigs.models import Band, BandInterest, Musician, Review
from gigs.pagination import chosen_item, paginate_list
from gigs.reviews import musician_review_problem

MUSICIAN_LOSS = (
    'Your profile with its links, your applications, bookmarks and messages, '
    'and every review by you or about you will be deleted.'
)
BAND_LOSS = (
    'Your profile, all your gigs with their applications and reviews, the messages you sent, '
    'and every review by you or about you will be deleted.'
)


def musicians_list(request):
    """
    Shows the page for browsing all registered musicians with a dropdown filter,
    and the chosen musician beside it.
    """
    musicians = Musician.objects.select_related('user').order_by('id')
    known_instruments = [choice.value for choice in INSTRUMENTS_TO_PLAY]
    instrument_filter = spelled_like_choice(request.GET.get('instrument', '').strip(), known_instruments)
    everyone = musicians

    if instrument_filter:
        musicians = musicians.filter(instruments__icontains=instrument_filter)

    musicians_page, page_query = paginate_list(request, musicians, leave_out=['musician'])
    chosen = chosen_item(request, 'musician', everyone) or next(iter(musicians_page), None)
    return render(request, 'gigs/musicians_list.html', {
        'musicians': musicians_page,
        'page_obj': musicians_page,
        'page_query': page_query,
        'instrument_choices': INSTRUMENTS_TO_PLAY,
        'selected_instrument': instrument_filter,
        'is_known_instrument': instrument_filter in known_instruments,
        'chosen': chosen,
        **(_musician_details(chosen, request.user) if chosen else {}),
    })


def musician_detail(request, id):
    """
    Shows a specific musician's public profile and reviews.
    """
    musician = get_object_or_404(Musician.objects.select_related('user'), id=id)
    return render(request, 'gigs/musician_detail.html', _musician_details(musician, request.user))


def bands_list(request):
    """
    Shows the page for browsing all registered bands, and the chosen band beside it.
    """
    bands = Band.objects.order_by('id')
    with_open_gigs = bands.annotate(open_gig_count=Count('listing', filter=Q(listing__in=open_gigs())))
    bands_page, page_query = paginate_list(request, with_open_gigs, leave_out=['band'])
    chosen = chosen_item(request, 'band', bands) or next(iter(bands_page), None)
    return render(request, 'gigs/bands_list.html', {
        'bands': bands_page,
        'page_obj': bands_page,
        'page_query': page_query,
        'chosen': chosen,
        **(_band_details(chosen, request.user) if chosen else {}),
    })


def band_detail(request, id):
    """
    Shows the public profile for a specific band.
    """
    return render(request, 'gigs/band_detail.html', _band_details(get_object_or_404(Band, id=id), request.user))


@login_required
def my_profile(request):
    """
    A person's own profile: the form, and what others see. profile.js sends the form to update_profile. Without
    that script the form comes here: nothing is saved, and it is shown again with what was typed.
    """
    user = request.user
    typed = request.POST if request.method == 'POST' else None
    if hasattr(user, 'musician'):
        context = {**_musician_form(user, typed), **_musician_details(user.musician, user)}
    elif hasattr(user, 'band'):
        context = {**_band_form(user, typed), **_band_details(user.band, user)}
    else:
        return redirect('gigs:home')

    if typed is not None:
        messages.error(request, 'Your profile was not saved, because JavaScript had not loaded. Press Save profile again.')
    return render(request, 'gigs/my_profile.html', context, status=200 if typed is None else 400)


def _musician_form(user, typed):
    musician = user.musician
    choices = {choice.value: choice.label for choice in INSTRUMENTS_TO_PLAY}
    instrument = spelled_like_choice(musician.instruments, choices)
    if instrument:
        choices.setdefault(instrument, instrument)
    saved = {'about': musician.bio, 'instruments': instrument, 'age': musician.age}
    return {
        'profile': musician,
        'account_form': _account_form(user, typed),
        'form': MusicianEditForm(initial=typed or saved, instruments=choices.items()),
        'own_links': [{'id': link.id, 'url': link.url, 'is_web_link': is_web_link(link.url)}
                      for link in musician.media_links.order_by('id')],
        'loss': MUSICIAN_LOSS,
    }


def _band_form(user, typed):
    return {
        'profile': user.band,
        'account_form': _account_form(user, typed),
        'form': BandEditForm(initial=typed or {'about': user.band.bio, 'band_name': user.band.name}),
        'loss': BAND_LOSS,
    }


def _account_form(user, typed):
    saved = {'username': user.username, 'firstname': user.first_name, 'surname': user.last_name}
    return AccountEditForm(initial=typed or saved, user=user)


def _musician_details(musician, user):
    """What gigs/_musician_details.html shows this user about one musician."""
    is_own_profile = musician.user_id == user.pk
    band = getattr(user, 'band', None)
    has_reached_out = band is not None and BandInterest.objects.filter(band=band, musician=musician).exists()
    links = [musician.media_link, *musician.media_links.order_by('id').values_list('url', flat=True)]
    return {
        'musician': musician,
        'full_name': musician.user.get_full_name(),
        'media_links': [link for link in links if is_web_link(link)],
        'reviews': _reviews_of(musician),
        'is_own_profile': is_own_profile,
        'has_reached_out': has_reached_out,
        'can_reach_out': band is not None and not is_own_profile and not has_reached_out,
        'message_max_length': INTEREST_MESSAGE_MAX_LENGTH,
        'has_reviewed': user.is_authenticated and Review.objects.filter(
            reviewer=user, reviewee=musician.user, listing__isnull=True).exists(),
        'can_review': user.is_authenticated and musician_review_problem(user, musician) is None,
    }


def _band_details(band, user):
    """What gigs/_band_details.html shows this user about one band."""
    return {
        'band': band,
        'gig_rows': rows_for(open_gigs().filter(band=band).order_by('deadline', 'id'), user),
        'reviews': _reviews_of(band),
        'is_own_profile': band.user_id == user.pk,
    }


def _reviews_of(profile):
    """The reviews this band or musician received, newest first."""
    return Review.objects.filter(reviewee_id=profile.user_id).select_related(
        'reviewer__band', 'listing').order_by('-id')
