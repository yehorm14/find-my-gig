import functools
import json
import logging
from urllib.parse import unquote, urljoin, urlsplit

from django.conf import settings
from django.contrib import messages
from django.contrib.auth import login, logout
from django.contrib.auth.decorators import login_required
from django.contrib.auth.views import LoginView
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.db.models import F
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils import timezone
from django.views import defaults

from gigs.forms import (
    AccountEditForm,
    BandEditForm,
    InterestMessageForm,
    ListingCreateForm,
    MusicianEditForm,
    UserSignUpForm,
)

# Local App Imports
from gigs.gig_filters import (
    ANSWERS,
    INSTRUMENTS_TO_PLAY,
    NO_FILTERS,
    applied_gigs,
    cities_with_open_gigs,
    count_by_instrument,
    describe_applicants,
    describe_closing_day,
    describe_gigs,
    describe_loss,
    gigs_for_any_instrument,
    gigs_of,
    open_gigs,
    read_gig_filters,
    rows_for,
    saved_gigs,
    spelled_like_choice,
)
from gigs.models import Application, Band, BandInterest, Listing, MediaLink, Musician, Review
from gigs.pagination import chosen_item, paginate_list
from gigs.reviews import RATINGS, ReviewForm, gig_review_problem, musician_review_problem

# Set up a logger for tracking issues in production
logger = logging.getLogger(__name__)


# ==============================================================================
# --- 1. CORE PAGES (Browsing & Viewing) ---
# ==============================================================================

def page_not_found(request, exception):
    """The 404 page. A page that is missing has no route, also when its address looks like a real one."""
    request.resolver_match = None
    return defaults.page_not_found(request, exception)


def home(request):
    """Show the gig list to visitors and send signed-in users to their dashboard."""
    if request.user.is_authenticated:
        return redirect('gigs:dashboard')

    return gig_listings(request)


def gig_listings(request):
    """
    The gig list with its filters and the number of gigs behind each instrument.
    Gigs whose deadline has passed are hidden unless ?show_past=1 is given.
    """
    filters = read_gig_filters(request.GET, request.user)
    sort_by = request.GET.get('sort', '')
    cities = cities_with_open_gigs()
    city = spelled_like_choice(filters.city, cities)
    gigs_for_counts = gigs_for_any_instrument(filters)
    gigs_queryset = gigs_for_counts.filter(filters.instrument.matches).select_related('band')

    # Apply sorting
    if sort_by == 'name':
        gigs_queryset = gigs_queryset.order_by('title', 'id')
    else:
        gigs_queryset = gigs_queryset.order_by('deadline', 'id')
    
    gig_list = _list_and_details(request, gigs_queryset)

    context = {
        **gig_list,
        'heading': describe_gigs(filters, city, gig_list['gigs'].paginator.count),
        'instrument_choices': count_by_instrument(gigs_for_counts),
        'selected_instrument': filters.instrument.value,
        'cities': cities,
        'selected_city': city,
        'urgent': filters.urgent,
        'yours': filters.only_for_musician is not None,
        'selected_date': filters.deadline.isoformat() if filters.deadline else '',
        'current_sort': sort_by,
        'show_past': filters.show_past,
        'is_filtered': filters != NO_FILTERS,
        'is_musician': hasattr(request.user, 'musician'),
    }
    return render(request, 'gigs/gig_listings.html', context)


def _list_and_details(request, gigs, to_choose_from=None):
    """One page of a list of gigs, and the details of the gig named in the address, else of the first one."""
    gigs_page, page_query = paginate_list(request, gigs, leave_out=['gig'])
    if to_choose_from is None:
        to_choose_from = Listing.objects.select_related('band')
    chosen_gig = chosen_item(request, 'gig', to_choose_from) or next(iter(gigs_page), None)
    return {
        'gigs': gigs_page,
        'rows': rows_for(gigs_page, request.user),
        'page_obj': gigs_page,
        'page_query': page_query,
        'chosen_gig': chosen_gig,
        **(_details_of(chosen_gig, request.user) if chosen_gig else {}),
    }


def gig_detail(request, gig_id):
    """The page of one gig. The gig list shows the same details beside the list."""
    listing = get_object_or_404(Listing.objects.select_related('band'), id=gig_id)
    return render(request, 'gigs/gig_detail.html', {'listing': listing, **_details_of(listing, request.user)})


def _details_of(gig, user):
    """What gigs/_gig_details.html shows this user about one gig."""
    today = timezone.localdate()
    applicants = gig.applications_received
    has_applied = user.is_authenticated and applicants.filter(applicant=user).exists()
    is_own_gig = gig.band.user_id == user.pk
    is_open = gig.deadline >= today
    can_act = not is_own_gig and (hasattr(user, 'musician') or not user.is_authenticated)
    return {
        'gig': gig,
        'closing_day': describe_closing_day(gig.deadline, today),
        'applicants': describe_applicants(applicants.count(), has_applied),
        'is_open': is_open,
        'is_own_gig': is_own_gig,
        'has_applied': has_applied,
        'can_apply': can_act and is_open and not has_applied,
        'can_save': can_act,
        'is_saved': user.is_authenticated and gig.bookmarks.filter(id=user.id).exists(),
        'has_reviewed': user.is_authenticated and Review.objects.filter(reviewer=user, listing=gig).exists(),
        'can_review': user.is_authenticated and gig_review_problem(user, gig) is None,
        'has_map': bool(settings.GOOGLE_MAPS_FRONTEND_KEY) and None not in (gig.latitude, gig.longitude),
        'google_maps_frontend_key': settings.GOOGLE_MAPS_FRONTEND_KEY,
    }

# ==============================================================================
# --- 2. USER DASHBOARD & MANAGEMENT ---
# ==============================================================================

DASHBOARD_ROWS = 5
DASHBOARD_MESSAGES = 3


@login_required
def dashboard(request):
    """The start page of a musician or band, with what needs an answer or comes next on top."""
    if hasattr(request.user, 'musician'):
        return render(request, 'gigs/musician_dashboard.html', _musician_overview(request.user))
    if hasattr(request.user, 'band'):
        return render(request, 'gigs/band_dashboard.html', _band_overview(request.user))
    return render(request, 'gigs/no_profile.html')


def _musician_overview(user):
    applied = applied_gigs(user)
    received = user.musician.received_interests.select_related('band').order_by('-created_at', '-id')
    return {
        'answers': _first_rows(applied.filter(pk__in=open_gigs()).exclude(answer=Application.PENDING), user),
        'pending': _first_rows(applied.filter(answer=Application.PENDING), user),
        'received': received[:DASHBOARD_MESSAGES],
        'application_count': applied.count(),
        'saved_count': user.saved_gigs.count(),
        'message_count': received.count(),
        'review_count': user.reviews_received.count(),
    }


def _band_overview(user):
    gigs = gigs_of(user.band)
    return {
        'waiting': _first_rows(gigs.filter(waiting__gt=0), user),
        'open': _first_rows(gigs.filter(waiting=0, pk__in=open_gigs()), user),
        'gig_count': gigs.count(),
        'sent_count': BandInterest.objects.filter(band=user.band).count(),
        'review_count': user.reviews_received.count(),
    }


def _first_rows(gigs, user):
    return {'rows': rows_for(gigs[:DASHBOARD_ROWS], user), 'count': gigs.count(), 'shown': DASHBOARD_ROWS}


@login_required
def my_applications(request):
    """The gigs a musician applied for, with the answers."""
    if not hasattr(request.user, 'musician'):
        return redirect('gigs:dashboard')

    applied = applied_gigs(request.user)
    context = _list_and_details(request, applied)
    chosen = applied.filter(pk=context['chosen_gig'].pk).first() if context['chosen_gig'] else None
    context['answer'] = ANSWERS[chosen.answer] if chosen else ''
    return render(request, 'gigs/my_applications.html', context)


@login_required
def my_bookmarks(request):
    """The gigs a musician saved."""
    if not hasattr(request.user, 'musician'):
        return redirect('gigs:dashboard')

    return render(request, 'gigs/my_bookmarks.html', _list_and_details(request, saved_gigs(request.user)))


@login_required
def my_reviews(request):
    """The reviews about this user, or with ?show=written the ones this user wrote."""
    is_written = request.GET.get('show') == 'written'
    reviews = request.user.reviews_written if is_written else request.user.reviews_received
    reviews_page, page_query = paginate_list(request, reviews.select_related(
        'reviewer__band', 'reviewee__band', 'listing').order_by('-id'))
    return render(request, 'gigs/my_reviews.html', {
        'reviews': reviews_page,
        'page_obj': reviews_page,
        'page_query': page_query,
        'is_written': is_written,
        'is_musician': hasattr(request.user, 'musician'),
        'is_band': hasattr(request.user, 'band'),
    })


@login_required
def my_listings(request):
    """The gigs of a band, with the applicants of the chosen one."""
    if not hasattr(request.user, 'band'):
        return redirect('gigs:dashboard')

    gigs = gigs_of(request.user.band)
    context = {'is_own': True, **_list_and_details(request, gigs, to_choose_from=gigs)}
    chosen = context['chosen_gig']
    if chosen:
        applications = chosen.applications_received.select_related('applicant__musician').order_by('date_applied', 'id')
        context['applications'] = applications
        context['loss'] = describe_loss(len(applications), chosen.reviews.count())
    return render(request, 'gigs/my_listings.html', context)


@login_required
def my_profile(request):
    """
    Shows the user's editable profile settings.
    """
    if hasattr(request.user, 'musician'):
        context = {
            'profile': request.user.musician,
            'profile_type': 'musician',
            'media_links': request.user.musician.media_links.all()
        }
        return render(request, 'gigs/my_profile_musician.html', context)
        
    elif hasattr(request.user, 'band'):
        context = {
            'profile': request.user.band,
            'profile_type': 'band',
            'media_links': []
        }
        return render(request, 'gigs/my_profile_band.html', context)
        
    return redirect('gigs:home')

@login_required
def my_reach_outs(request):
    """The messages a band sent to musicians, newest first."""
    if not hasattr(request.user, 'band'):
        return redirect('gigs:dashboard')

    sent = BandInterest.objects.filter(band=request.user.band).select_related('musician__user')
    return render(request, 'gigs/my_reach_outs.html', _page_of_messages(request, sent))


def _page_of_messages(request, interests):
    messages_page, page_query = paginate_list(request, interests.order_by('-created_at', '-id'))
    return {'interests': messages_page, 'page_obj': messages_page, 'page_query': page_query}


@login_required
def create_gig(request):
    """
    The page Post a gig. post_gig.js sends the form to create_gig_listing. Without that script the
    form comes here: nothing is posted, and it is shown again with what was typed.
    """
    if not hasattr(request.user, 'band'):
        return render(request, 'gigs/create_gig.html', status=403)

    if request.method != 'POST':
        return render(request, 'gigs/create_gig.html', {'form': _listing_form()})
    messages.error(request, 'Your gig was not posted, because JavaScript had not loaded. Press Post gig again.')
    return render(request, 'gigs/create_gig.html', {'form': _listing_form(request.POST)}, status=400)


def _listing_form(data=None):
    return ListingCreateForm(data, instruments=[(choice.value, choice.label) for choice in INSTRUMENTS_TO_PLAY])


def login_required_error():
    """JSON answer for an anonymous call to an AJAX endpoint (the JS sends the user to login)."""
    return JsonResponse({'success': False, 'error': 'login_required'}, status=401)


def json_login_required(view_func):
    """
    Like @login_required, but for JSON endpoints: an anonymous request gets a
    401 JSON error instead of a 302 to the HTML login page, which fetch would
    follow and then fail to parse.
    """
    @functools.wraps(view_func)
    def wrapper(request, *args, **kwargs):
        if not request.user.is_authenticated:
            return login_required_error()
        return view_func(request, *args, **kwargs)
    return wrapper


# ==============================================================================
# --- 3. AUTHENTICATION & SETTINGS ---
# ==============================================================================

class SignInView(LoginView):
    """Signs in and leads back to the page the person came from, but never to signing in or out."""

    def get_redirect_url(self, *args, **kwargs):
        address = super().get_redirect_url(*args, **kwargs)
        path = urlsplit(urljoin(self.request.path, address)).path
        is_dead_end = f'{unquote(path).rstrip("/")}/' in (reverse('gigs:login'), reverse('gigs:logout'))
        return '' if is_dead_end else address


def signup_choice(request):
    """
    Handles the custom signup flow, separating users into Musicians 
    or Bands upon creation to enforce correct relational mapping.
    """
    if request.user.is_authenticated:
        return redirect('gigs:home')

    if request.method != 'POST':
        return render(request, 'gigs/signup.html', {'form': UserSignUpForm()})

    form = UserSignUpForm(request.POST)
    if not form.is_valid():
        return render(request, 'gigs/signup.html', {'form': form})

    try:
        with transaction.atomic():
            user = form.save()
            if form.cleaned_data['user_type'] == 'band':
                Band.objects.create(user=user, name=form.cleaned_data['band_name'])
            else:
                Musician.objects.create(user=user)
    except IntegrityError:
        form.refuse_taken_username()
        return render(request, 'gigs/signup.html', {'form': form})

    login(request, user)
    return redirect('gigs:my_profile')


@json_login_required
def update_profile(request):
    """
    Handles saving profile edits (bio, picture, instruments, etc.) via AJAX.
    Supports both JSON payloads and Multipart form data (for image uploads).

    All input is validated before anything is written, and the account, profile
    and media link changes are saved in one transaction. On invalid input nothing
    is changed and the response carries per-field errors:
    {'success': False, 'error': 'invalid' | 'username_taken', 'errors': {field: [messages]}}
    On success the links created this request are returned, in submitted order, as
    {'success': True, 'media_links': [{'id': ..., 'url': ...}]}
    """
    if request.method != 'POST':
        return redirect('gigs:my_profile')

    user = request.user

    if request.content_type and 'multipart' in request.content_type:
        data = request.POST
        files = request.FILES
    else:
        data = parse_json_body(request)
        if data is None:
            return json_error('invalid_json', 400)
        files = None

    is_musician = hasattr(user, 'musician')
    is_band = hasattr(user, 'band')
    if not (is_musician or is_band):
        return json_error('no_profile', 403)

    account_form = AccountEditForm(data, user=user)
    profile_form_class = MusicianEditForm if is_musician else BandEditForm
    profile_form = profile_form_class(data, files)

    # Validate both so every field error is reported together.
    account_valid = account_form.is_valid()
    profile_valid = profile_form.is_valid()
    if not (account_valid and profile_valid):
        errors = {}
        for form in (account_form, profile_form):
            errors.update({field: [str(e) for e in errs] for field, errs in form.errors.items()})
        code = 'username_taken' if 'username' in account_form.errors and \
            account_form.errors.as_data()['username'][0].code == 'username_taken' else 'invalid'
        return JsonResponse({'success': False, 'error': code, 'errors': errors}, status=400)

    account = account_form.cleaned_data
    cleaned = profile_form.cleaned_data
    try:
        with transaction.atomic():
            user.username = account['username']
            # A page without these fields (the band profile) leaves them out: keep the saved names.
            if 'firstname' in data:
                user.first_name = account['firstname']
            if 'surname' in data:
                user.last_name = account['surname']
            user.save()

            if is_musician:
                profile = user.musician
                profile.bio = cleaned['about']
                if cleaned['age'] is not None:
                    profile.age = cleaned['age']
                profile.instruments = cleaned['instruments']
                if cleaned['profile_picture']:
                    profile.profile_picture = cleaned['profile_picture']
                profile.save()

                # Only this musician's links can be removed; new links are added
                # alongside the existing ones.
                if cleaned['delete_media']:
                    MediaLink.objects.filter(musician=profile, id__in=cleaned['delete_media']).delete()
                # Created one by one so each new link's id can be returned to the page.
                saved_links = [MediaLink.objects.create(musician=profile, url=url)
                               for url in cleaned['media_links']]
            else:
                profile = user.band
                profile.bio = cleaned['about']
                if cleaned['band_name']:
                    profile.name = cleaned['band_name']
                if cleaned['profile_picture']:
                    profile.profile_picture = cleaned['profile_picture']
                profile.save()
                saved_links = []
    except IntegrityError:
        # Lost a race for the username between validation and saving.
        return JsonResponse({'success': False, 'error': 'username_taken',
                             'errors': {'username': ['That username is already taken.']}},
                            status=400)

    return json_success(media_links=[{'id': link.id, 'url': link.url} for link in saved_links])


@json_login_required
def delete_account(request):
    """Permanently deletes the logged-in user and their cascaded profile."""
    if request.method == 'POST':
        user = request.user
        logout(request)
        user.delete()
        return json_success()
    return json_error('Invalid request method', 405)


# ==============================================================================
# --- 4. AJAX ACTIONS (Gigs, Apps, Bookmarks) ---
# ==============================================================================

@json_login_required
def create_gig_listing(request):
    """
    Allows a Band to post a new Gig via an AJAX payload.
    """
    if request.method == 'POST':
        if not hasattr(request.user, 'band'):
            return json_error('not_a_band', 403)

        data = parse_json_body(request)
        if data is None:
            return json_error('invalid_json', 400)
        form = _listing_form({name: str(data.get(name) or '').strip() for name in ListingCreateForm.base_fields})
        if not form.is_valid():
            return _listing_refused(form)
        cleaned = form.cleaned_data

        try:
            listing = Listing.objects.create(
                band=request.user.band,
                title=cleaned['title'],
                req_instruments=cleaned['req_instruments'],
                deadline=cleaned['date'],
                description=cleaned['description'],
                location=cleaned['location'],
                is_urgent=cleaned['is_urgent'],
            )
        except (ValidationError, ValueError):
            return json_error('invalid_data', 400)

        return JsonResponse({
            'success': True,
            'listing': {
                'id': listing.id,
                'title': listing.title,
                'req_instruments': listing.req_instruments,
                'deadline': str(listing.deadline),
                'location': listing.location,
                'description': listing.description,
            }
        })
        
    return json_error('Invalid request method', 405)

    
@json_login_required
def delete_listing(request, listing_id):
    """Allows a Band to delete their own listing."""
    if request.method == 'POST':
        if not hasattr(request.user, 'band'):
            return json_error('not_a_band', 403)
        try:
            listing = Listing.objects.get(id=listing_id, band=request.user.band)
            listing.delete()
            return json_success()
        except Listing.DoesNotExist:
            return json_error('not_found', 404)
    return json_error('invalid_request', 405)


def _listing_refused(form):
    """The answer to a gig with something wrong: one code, and the messages of each field."""
    codes = {error.code for errors in form.errors.as_data().values() for error in errors}
    code = 'missing_fields' if 'required' in codes else 'field_too_long' if 'max_length' in codes else 'invalid_data'
    errors = {name: [str(error) for error in found] for name, found in form.errors.items()}
    message = ' '.join(f'{form.fields[name].label}: {" ".join(found)}' for name, found in errors.items())
    return json_error(code, 400, message=message, errors=errors)


def json_error(error, status=400, message=None, errors=None):
    """
    Standard failure payload for the AJAX endpoints. The HTTP status says what
    kind of failure it was: 400 bad input, 401 not logged in, 403 not allowed
    (wrong role), 404 not found, 405 wrong method. `message` is text for the user,
    `errors` holds the messages of each field that was wrong.
    """
    payload = {'success': False, 'error': error}
    if message:
        payload['message'] = message
    if errors:
        payload['errors'] = errors
    return JsonResponse(payload, status=status)


def json_success(**extra):
    """Standard success payload for the AJAX endpoints."""
    return JsonResponse({'success': True, **extra})


def parse_json_body(request):
    """Return the decoded JSON object in the request body, or None if it is malformed."""
    try:
        data = json.loads(request.body)
    except (ValueError, UnicodeDecodeError):
        return None
    return data if isinstance(data, dict) else None


def listing_action(view_func):
    """
    Shared boilerplate for the AJAX endpoints that act on one Listing.
    Requires POST and a logged-in user (answering with JSON errors rather
    than redirects), then calls view_func(request, listing).
    """
    @functools.wraps(view_func)
    def wrapper(request, gig_id):
        if request.method != 'POST':
            return json_error('Invalid request', 405)
        if not request.user.is_authenticated:
            return login_required_error()
        try:
            listing = Listing.objects.get(id=gig_id)
        except Listing.DoesNotExist:
            return json_error('not_found', 404)
        return view_func(request, listing)
    return wrapper


@listing_action
def apply_gig(request, listing):
    """Creates an Application linking a Musician to a Gig. Bands cannot apply."""
    if not hasattr(request.user, 'musician'):
        return json_error('not_a_musician', 403)
    if listing.band.user == request.user:
        return json_error('own_gig', 403)
    if Application.objects.filter(applicant=request.user, listing=listing).exists():
        return json_error('already_applied', 400)
    if listing.deadline < timezone.localdate():
        return json_error('deadline_passed', 400)

    try:
        with transaction.atomic():
            Application.objects.create(applicant=request.user, listing=listing)
    except IntegrityError:
        # Lost a race with a concurrent identical request.
        return json_error('already_applied', 400)
    return json_success()


def _set_application_status(request, application_id, status):
    """
    Shared body of the accept/decline endpoints. Only the band that owns the
    application's listing may change it; anyone else gets the same 'not_found'
    as for a missing application, and nothing is changed.
    """
    if request.method != 'POST':
        return json_error('invalid_request', 405)
    if not request.user.is_authenticated:
        return login_required_error()
    if not hasattr(request.user, 'band'):
        return json_error('not_a_band', 403)
    try:
        application = Application.objects.get(id=application_id, listing__band=request.user.band)
    except Application.DoesNotExist:
        return json_error('not_found', 404)
    # update() reports 0 rows if the musician withdrew in the meantime, where save() would crash.
    if not Application.objects.filter(id=application.id).update(status=status):
        return json_error('not_found', 404)
    return json_success(status=status)


def accept_application(request, application_id):
    """Allows a Band to accept an application to one of its listings."""
    return _set_application_status(request, application_id, Application.ACCEPTED)


def decline_application(request, application_id):
    """Allows a Band to decline an application to one of its listings."""
    return _set_application_status(request, application_id, Application.DECLINED)


@listing_action
def withdraw_gig(request, listing):
    """Deletes an Application linking a Musician to a Gig."""
    Application.objects.filter(applicant=request.user, listing=listing).delete()
    return json_success()


@listing_action
def save_gig(request, listing):
    """Adds the Gig to the user's Bookmarked Gigs list."""
    listing.bookmarks.add(request.user)
    return json_success()


@listing_action
def unsave_gig(request, listing):
    """Removes the Gig from the user's Bookmarked Gigs list."""
    listing.bookmarks.remove(request.user)
    return json_success()


# ==============================================================================
# --- 5. REVIEWS & FEEDBACK ---
# ==============================================================================
@login_required
def submit_review(request, gig_id):
    """A musician accepted for a gig reviews the band behind it (see gigs/reviews.py)."""
    listing = get_object_or_404(Listing, id=gig_id)
    target_user = listing.band.user

    problem = gig_review_problem(request.user, listing)
    if problem:
        messages.error(request, problem)
        return redirect('gigs:gig_detail', gig_id=listing.id)

    form = ReviewForm(request.POST or None)
    status = 200
    if request.method == 'POST':
        if form.is_valid():
            try:
                with transaction.atomic():
                    Review.objects.create(
                        reviewer=request.user,
                        reviewee=target_user,
                        listing=listing,
                        rating=form.cleaned_data['rating'],
                        comment=form.cleaned_data['comment'],
                    )
            except IntegrityError:
                # A concurrent submission got there first.
                messages.error(request, "You have already left a review for this gig!")
                return redirect('gigs:gig_detail', gig_id=listing.id)
            messages.success(request, "Your review has been successfully published!")
            return redirect('gigs:gig_detail', gig_id=listing.id)
        status = 400

    context = {
        'listing': listing,
        'target_user': target_user,
        'form': form,
        'ratings': RATINGS,
    }
    return render(request, 'gigs/gig_review.html', context, status=status)

@login_required
def submit_musician_review(request, musician_id):
    """A band reviews a musician it accepted for one of its gigs (see gigs/reviews.py)."""
    musician = get_object_or_404(Musician, id=musician_id)

    problem = musician_review_problem(request.user, musician)
    if problem:
        messages.error(request, problem)
        return redirect('gigs:musician_detail', id=musician_id)

    form = None
    status = 200
    if request.method == 'POST':
        form = ReviewForm({'rating': request.POST.get('rating'), 'comment': request.POST.get('feedback')})
        if form.is_valid():
            try:
                with transaction.atomic():
                    Review.objects.create(
                        reviewer=request.user,
                        reviewee=musician.user,
                        rating=form.cleaned_data['rating'],
                        comment=form.cleaned_data['comment'],
                    )
            except IntegrityError:
                messages.error(request, "You have already reviewed this musician.")
                return redirect('gigs:musician_detail', id=musician_id)
            messages.success(request, "Your review has been published.")
            return redirect('gigs:musician_detail', id=musician_id)
        status = 400

    return render(request, 'gigs/musician_review.html', {'musician': musician, 'form': form, 'ratings': RATINGS}, status=status)


@json_login_required
def send_interest(request, musician_id):
    """Allows a Band to send a simple interest message to a Musician via AJAX."""
    if request.method == 'POST':
        if not hasattr(request.user, 'band'):
            return json_error('Only bands can send interest.', 403)

        band = request.user.band
        try:
            musician = Musician.objects.get(id=musician_id)
        except Musician.DoesNotExist:
            return json_error('not_found', 404)
        data = parse_json_body(request)
        if data is None:
            return json_error('invalid_json', 400)
        message = data.get('message') if isinstance(data, dict) else None

        if not isinstance(message, str) or not message.strip():
            return json_error('Message cannot be empty.', 400)
        form = InterestMessageForm({'message': message.strip()})
        if not form.is_valid():
            return json_error('message_too_long', 400)
        message = form.cleaned_data['message']

        with transaction.atomic():
            _let_other_requests_wait(band)
            if BandInterest.objects.filter(band=band, musician=musician).exists():
                return json_error('You have already reached out to this musician.', 400)
            BandInterest.objects.create(band=band, musician=musician, message=message)
        return json_success()
        
    return json_error('Invalid request method', 405)
    

def _let_other_requests_wait(band):
    """
    Locks the row of a band until the transaction ends, with a write that changes nothing,
    because SQLite has no SELECT FOR UPDATE. See docs/decisions/ADR-010.
    """
    Band.objects.filter(pk=band.pk).update(name=F('name'))


@login_required
def my_inbox(request):
    """Shows a Musician all the interest messages they have received."""
    if not hasattr(request.user, 'musician'):
        return redirect('gigs:dashboard')

    received = request.user.musician.received_interests.select_related('band')
    return render(request, 'gigs/my_inbox.html', _page_of_messages(request, received))


@json_login_required
def delete_interest(request, interest_id):
    """Allows a Musician to delete an interest message from their inbox via AJAX."""
    if request.method == 'POST':
        try:
            musician = request.user.musician
            interest = BandInterest.objects.get(id=interest_id, musician=musician)
            interest.delete()
            return json_success()
        except (Musician.DoesNotExist, BandInterest.DoesNotExist):
            return json_error('not_found', 404)
            
    return json_error('Invalid request method', 405)