from django.conf import settings
from django.shortcuts import get_object_or_404, render

from gigs.models import Band, Musician, Review
from gigs.pagination import paginate_list
from gigs.reviews import musician_review_problem


def musicians_list(request):
    """
    Shows the page for browsing all registered musicians with a dropdown filter.
    """
    musicians = Musician.objects.all()
    instrument_filter = request.GET.get('instrument', '')

    if instrument_filter:
        musicians = musicians.filter(instruments__icontains=instrument_filter)

    musicians_page, page_query = paginate_list(request, musicians.order_by('id'))
    return render(request, 'gigs/musicians_list.html', {
        'musicians': musicians_page,
        'page_obj': musicians_page,
        'page_query': page_query,
        'selected_instrument': instrument_filter
    })


def musician_detail(request, id):
    """
    Shows a specific musician's public profile and reviews.
    """
    musician = get_object_or_404(Musician, id=id)
    reviews = Review.objects.filter(reviewee=musician.user).order_by('-id')
    can_review = (request.user.is_authenticated
                  and musician_review_problem(request.user, musician) is None)

    context = {
        'musician': musician,
        'reviews': reviews,
        'can_review': can_review,
        'google_maps_frontend_key': settings.GOOGLE_MAPS_FRONTEND_KEY,
    }
    return render(request, 'gigs/musician_detail.html', context)


def bands_list(request):
    """
    Shows the page for browsing all registered bands.
    """
    bands_page, page_query = paginate_list(request, Band.objects.order_by('id'))
    return render(request, 'gigs/bands_list.html', {
        'bands': bands_page,
        'page_obj': bands_page,
        'page_query': page_query,
    })


def band_detail(request, id):
    """
    Shows the public profile for a specific band.
    """
    band = get_object_or_404(Band, id=id)
    context = {
        'band': band,
        'google_maps_frontend_key': settings.GOOGLE_MAPS_FRONTEND_KEY,
    }
    return render(request, 'gigs/band_detail.html', context)
