from django.contrib import messages
from django.core.paginator import Paginator

LIST_PAGE_SIZE = 20


def paginate_list(request, queryset, leave_out=()):
    """
    Returns (page, query_string) for a list view: the requested page of the
    queryset, and the current GET parameters minus 'page' and those in leave_out,
    so the template can keep filters and sort in its page links.
    """
    page = Paginator(queryset, LIST_PAGE_SIZE).get_page(request.GET.get('page'))
    params = request.GET.copy()
    for name in ('page', *leave_out):
        params.pop(name, None)
    return page, params.urlencode()


def chosen_item(request, kind, queryset):
    """The gig, band or musician named in the address, also when it is not on this page. One that is gone is reported."""
    try:
        item_id = int(request.GET.get(kind, ''))
    except ValueError:
        return None
    item = queryset.filter(pk=item_id).first()
    if item is None:
        messages.error(request, f'This {kind} is no longer there.')
    return item
