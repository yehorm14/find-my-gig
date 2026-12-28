/**
 * Keeps the gig list and the details of the chosen gig in step with the address, without leaving the page.
 * Every choice asks the server for the page at the new address and takes the parts marked data-live from
 * the answer. The newest choice wins. When one fails, the page returns to what it showed.
 */
document.addEventListener('DOMContentLoaded', function () {
    const form = document.getElementById('gig-filters');
    if (!form) return;

    const list = document.getElementById('gigs-list');
    const details = document.getElementById('gig-details');
    const load = createPageLoader();
    const panel = createGigPanel(leaveSheetAddress, followWidth);
    let shown = Object.assign(readAddress(), { filters: readFilters(form) });
    let wanted = shown;
    let isLoading = false;
    let isGoingBack = false;
    let afterGoingBack = null;
    let pressedEnter = false;

    function show(next, options) {
        const filters = readFilters(form);
        wanted = next;
        isLoading = true;
        if (!options.keepMessages) clearStatusMessages();
        if (options.opensGig) panel.startLoading();
        else list.setAttribute('aria-busy', 'true');
        markRow();

        load(addressOf(next))
            .then(function (page) {
                if (options.onlyIfListed && next.gig && !page.getElementById('row-' + next.gig)) {
                    show({ query: next.query, gig: '' }, options);
                    return;
                }
                const isGone = Boolean(next.gig) && gigIn(page) !== next.gig;
                takeLiveParts(page);
                shown = { query: next.query, gig: isGone ? '' : next.gig, filters: filters };
                settle();
                if (isGone) {
                    panel.close();
                    if (!gigIn(document)) focusById('says');
                    showMessage('This gig is no longer there.', 'error');
                } else if (options.opensGig) {
                    announceGig(options.byKeyboard);
                }
            })
            .catch(function () {
                restoreFilters(form, shown.filters);
                settle();
                if (options.opensGig) panel.close();
                if (options.failure) showMessage(options.failure, 'error');
            });
    }

    function settle() {
        wanted = shown;
        isLoading = false;
        list.removeAttribute('aria-busy');
        panel.stopLoading();
        writeAddress();
        markRow();
        endGigChanges();
    }

    function announceGig(byKeyboard) {
        const title = document.getElementById('gig-title');
        panel.announce(title.textContent);
        if (byKeyboard && panel.isWide()) title.focus({ preventScroll: true });
    }

    function addressOf(place) {
        const params = new URLSearchParams(place.query);
        if (place.gig) params.set('gig', place.gig);
        const query = params.toString();
        return form.getAttribute('action') + (query ? '?' + query : '');
    }

    function writeAddress() {
        const gig = panel.isWide() || panel.isOpen() ? shown.gig : '';
        window.history.replaceState(window.history.state, '', addressOf({ query: shown.query, gig: gig }));
        pointSignInHere();
    }

    function markRow() {
        const gig = panel.isWide() || panel.isOpen() ? wanted.gig || gigIn(document) : '';
        list.querySelectorAll('a.row').forEach(function (row) {
            if (row.dataset.gigId === gig) row.setAttribute('aria-current', 'true');
            else row.removeAttribute('aria-current');
        });
    }

    function chooseGig(gig, row, byKeyboard) {
        if (isGoingBack) {
            afterGoingBack = function () { chooseGig(gig, row, byKeyboard); };
            return;
        }
        const next = { query: wanted.query, gig: gig };
        if (!panel.isWide()) openSheet(next, row);
        if (isLoading || gigIn(document) !== gig) {
            show(next, { opensGig: true, byKeyboard: byKeyboard, failure: 'Could not load this gig. Please try again.' });
            return;
        }
        clearStatusMessages();
        shown = Object.assign({}, shown, { gig: gig });
        settle();
        announceGig(byKeyboard);
    }

    function openSheet(next, row) {
        if (!isSheetAddress()) {
            window.history.replaceState(null, '', addressOf({ query: next.query, gig: '' }));
            window.history.pushState({ sheet: true }, '', addressOf(next));
        }
        panel.open(row || document.getElementById('row-' + next.gig) || document.getElementById('says'));
    }

    function leaveSheetAddress() {
        if (panel.isWide() || !isSheetAddress()) return;
        isGoingBack = true;
        window.history.back();
    }

    function followWidth() {
        if (!panel.isWide() && readAddress().gig && wanted.gig) openSheet(wanted);
        if (!isLoading) settle();
    }

    function followHistory() {
        const target = readAddress();
        const leavesSheet = !target.gig && (isGoingBack || panel.isOpen());
        const next = afterGoingBack;
        isGoingBack = false;
        afterGoingBack = null;

        if (leavesSheet) {
            panel.close();
            if (isLoading) show({ query: wanted.query, gig: '' }, { failure: 'Could not load the gigs. Please try again.' });
            else settle();
            if (next) next();
        } else if (target.query !== shown.query) {
            window.location.reload();
        } else if (target.gig !== shown.gig && (target.gig || panel.isWide())) {
            chooseAgain(target);
        } else if (target.gig && !panel.isWide()) {
            openSheet(target);
            settle();
        }
    }

    function chooseAgain(target) {
        if (!panel.isWide()) openSheet(target);
        show(target, { opensGig: true, failure: 'Could not load this gig. Please try again.' });
    }

    function applyFilters() {
        const gig = panel.isWide() ? wanted.gig : '';
        show({ query: queryOf(form), gig: gig }, { onlyIfListed: true, failure: 'Could not load the gigs. Please try again.' });
    }

    document.getElementById('send-filters').hidden = true;
    form.addEventListener('change', applyFilters);
    form.addEventListener('submit', function (event) {
        event.preventDefault();
        applyFilters();
    });
    list.addEventListener('keydown', function (event) { pressedEnter = event.key === 'Enter'; });
    list.addEventListener('pointerdown', function () { pressedEnter = false; });
    list.addEventListener('click', function (event) {
        const row = event.target.closest('a.row');
        if (!row || opensElsewhere(event)) return;
        event.preventDefault();
        chooseGig(row.dataset.gigId, row, pressedEnter || event.detail === 0);
    });
    details.addEventListener('click', function (event) {
        if (!event.target.closest('[data-gig-action], [data-show-map]') || isLoading) return;
        shown = Object.assign({}, shown, { gig: gigIn(document) });
        settle();
    });
    details.addEventListener('keydown', function (event) {
        if (event.key === 'Escape' && panel.isWide()) focusById('row-' + gigIn(document), 'says');
    });
    document.addEventListener('gig-changed', function (event) {
        show(wanted, { keepMessages: true, failure: event.detail.failure });
    });
    window.addEventListener('popstate', followHistory);

    if (shown.gig && shown.gig !== gigIn(document)) shown.gig = '';
    if (shown.gig && !panel.isWide()) openSheet(shown);
    markRow();
});

function readAddress() {
    const query = new URLSearchParams(window.location.search);
    const gig = query.get('gig') || '';
    query.delete('gig');
    return { query: query.toString(), gig: gig };
}

/** The address also changes without a new page from the server, and the link has to lead back to it. */
function pointSignInHere() {
    const link = document.querySelector('#sign-in-entry a');
    if (link) link.search = new URLSearchParams({ next: window.location.pathname + window.location.search }).toString();
}

function isSheetAddress() {
    return Boolean(window.history.state && window.history.state.sheet);
}

function gigIn(page) {
    const article = page.querySelector('#gig-details [data-gig-id]');
    return article ? article.dataset.gigId : '';
}

function opensElsewhere(event) {
    return event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
}

function queryOf(form) {
    const chosen = Array.from(new FormData(form)).filter(function (entry) { return entry[1] !== ''; });
    return new URLSearchParams(chosen).toString();
}

function readFilters(form) {
    return Array.from(form.elements).map(function (control) {
        return { control: control, checked: control.checked, value: control.value };
    });
}

function restoreFilters(form, filters) {
    filters.forEach(function (filter) {
        filter.control.value = filter.value;
        filter.control.checked = filter.checked;
    });
    form.dispatchEvent(new Event('filters-restored'));
}
