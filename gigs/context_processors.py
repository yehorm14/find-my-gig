from functools import partial
from urllib.parse import urlencode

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
NO_RETURN_ROUTES = frozenset((
    'gigs:login', 'gigs:signup', 'gigs:password_reset', 'gigs:password_reset_done',
    'gigs:password_reset_confirm', 'gigs:password_reset_complete',
))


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
        path = reverse(route)
        is_sign_in = route == 'gigs:login'
        entries.append({
            'label': label, 'url': _sign_in_url(request) if is_sign_in else path,
            'is_current': path == current, 'is_sign_in': is_sign_in,
        })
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


def sign_in(request):
    """
    Globally injects 'sign_in_url', the login address that leads back to this
    page. The login view decides whether that address is safe to open.
    """
    return {'sign_in_url': partial(_sign_in_url, request)}


def _sign_in_url(request):
    path = reverse('gigs:login')
    came_from = _page_to_return_to(request)
    return f'{path}?{urlencode({"next": came_from})}' if came_from else path


def _page_to_return_to(request):
    if not request.resolver_match:
        return None
    route = request.resolver_match.view_name
    if route in NO_RETURN_ROUTES:
        return request.POST.get('next') or request.GET.get('next')
    if route == 'gigs:home':
        chosen = request.META.get('QUERY_STRING')
        return f'{reverse("gigs:gig_listings")}?{chosen}' if chosen else None
    return request.get_full_path() if request.method == 'GET' else None
