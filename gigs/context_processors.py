from functools import partial

from django.urls import reverse

from gigs.models import Band, Musician


def profile_type(request):
    """
    Globally injects 'profile_type' into all templates.
    Allows navbar and base layouts to adapt based on whether 
    the user is an admin, musician, or band.
    """
    if request.user.is_authenticated:
        if request.user.is_staff:
            return {'profile_type': 'admin'}
        if hasattr(request.user, 'musician'):
            return {'profile_type': 'musician'}
        elif hasattr(request.user, 'band'):
            return {'profile_type': 'band'}
            
    return {'profile_type': None}

def user_profile(request):
    """
    Globally injects 'profile_pic' into all templates.
    Fetches the profile picture for the authenticated user to display 
    in headers/navbars without requiring specific view logic.
    """
    if request.user.is_authenticated:
        try:
            pic = request.user.musician.profile_picture
            return {'profile_pic': pic}
        except Musician.DoesNotExist:
            pass
            
        try:
            pic = request.user.band.profile_picture
            return {'profile_pic': pic}
        except Band.DoesNotExist:
            pass
            
    return {'profile_pic': None}

PUBLIC_MENU = (
    ('Gigs', 'gigs:gig_listings'),
    ('Bands', 'gigs:bands_list'),
    ('Musicians', 'gigs:musicians_list'),
)
VISITOR_MENU = (('Sign in', 'gigs:login'), ('Sign up', 'gigs:signup'))
MUSICIAN_MENU = (
    ('Dashboard', 'gigs:dashboard'),
    ('Applications', 'gigs:my_applications'),
    ('Bookmarks', 'gigs:my_bookmarks'),
    ('Inbox', 'gigs:my_inbox'),
    ('Profile', 'gigs:my_profile'),
)
BAND_MENU = (
    ('Post a gig', 'gigs:create_gig'),
    ('Dashboard', 'gigs:dashboard'),
    ('My gigs', 'gigs:my_listings'),
    ('Reach-outs', 'gigs:my_reach_outs'),
    ('Profile', 'gigs:my_profile'),
)
ADMIN_MENU = (('Admin', 'admin:index'),)


def menu(request):
    """
    Globally injects 'menu_entries', the links of the side menu for this
    user. Templates that do not show the menu never pay for its queries.
    """
    return {'menu_entries': partial(_menu_entries, request)}


def _menu_entries(request):
    list_of_gigs = reverse('gigs:gig_listings')
    current = list_of_gigs if request.path == reverse('gigs:home') else request.path
    entries = []
    for label, route in PUBLIC_MENU + _personal_menu(request.user):
        url = reverse(route)
        entries.append({'label': label, 'url': url, 'is_current': url == current})
    return entries


def _personal_menu(user):
    if not user.is_authenticated:
        return VISITOR_MENU
    admin_menu = ADMIN_MENU if user.is_staff else ()
    if hasattr(user, 'musician'):
        return MUSICIAN_MENU + admin_menu
    if hasattr(user, 'band'):
        return BAND_MENU + admin_menu
    return admin_menu
