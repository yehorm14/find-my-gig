/**
 * Keeps a list and the details of its chosen item in step with the address, without leaving the page.
 * The element marked data-list-of names the kind of item: "gig", "band" or "musician". That is also its
 * name in the address and the start of the ids on the page. A list can have filters or none.
 * Every choice asks the server for the page at the new address and takes the parts marked data-live from
 * the answer. The newest choice wins. When one fails, the page returns to what it showed.
 */
document.addEventListener('DOMContentLoaded', function () {
    const root = document.querySelector('[data-list-of]');
    if (!root) return;

    const kind = root.dataset.listOf;
    const form = document.getElementById(kind + '-filters');
    const list = document.getElementById(kind + 's-list');
    const details = document.getElementById(kind + '-details');
    const itemFailure = 'Could not load this ' + kind + '. Please try again.';
    const listFailure = 'Could not load the ' + kind + 's. Please try again.';
    const load = createPageLoader();
    const panel = createDetailsPanel(kind, leaveSheetAddress, followWidth);
    let shown = Object.assign(readAddress(), { filters: readFilters(form) });
    let wanted = shown;
    let isLoading = false;
    let loadingOptions = {};
    let isGoingBack = false;
    let afterGoingBack = null;
    let pressedEnter = false;

    function show(next, options) {
        const filters = readFilters(form);
        wanted = next;
        isLoading = true;
        loadingOptions = options;
        if (!options.keepMessages) clearStatusMessages();
        if (options.opensItem) panel.startLoading();
        else list.setAttribute('aria-busy', 'true');
        markRow();

        load(addressOf(next))
            .then(function (page) {
                if (options.onlyIfListed && next.item && !page.getElementById('row-' + next.item)) {
                    show({ query: next.query, item: '' }, options);
                    return;
                }
                const isGone = Boolean(next.item) && itemIn(page) !== next.item;
                takeLiveParts(page);
                shown = { query: next.query, item: isGone || options.isClosed ? '' : next.item, filters: filters };
                settle();
                if (isGone || options.isRemoved) {
                    panel.close();
                    if (!itemIn(document)) focusById('says');
                }
                if (isGone) {
                    showMessage('This ' + kind + ' is no longer there.', 'error');
                } else if (options.done) {
                    showMessage(options.done, 'success');
                } else if (options.opensItem) {
                    announceItem(options.byKeyboard);
                }
            })
            .catch(function () {
                restoreFilters(form, shown.filters);
                settle();
                if (options.opensItem) panel.close();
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
        endChanges();
    }

    function announceItem(byKeyboard) {
        const title = document.getElementById(kind + '-title');
        panel.announce(title.textContent);
        if (byKeyboard && panel.isWide()) title.focus({ preventScroll: true });
    }

    function addressOf(place) {
        const params = new URLSearchParams(place.query);
        if (place.item) params.set(kind, place.item);
        const query = params.toString();
        return root.dataset.address + (query ? '?' + query : '');
    }

    function writeAddress() {
        const item = panel.isWide() || panel.isOpen() ? shown.item : '';
        window.history.replaceState(window.history.state, '', addressOf({ query: shown.query, item: item }));
        pointSignInHere();
    }

    function markRow() {
        const item = panel.isWide() || panel.isOpen() ? wanted.item || itemIn(document) : '';
        list.querySelectorAll('a.row').forEach(function (row) {
            if (row.dataset.itemId === item) row.setAttribute('aria-current', 'true');
            else row.removeAttribute('aria-current');
        });
    }

    function chooseItem(item, row, byKeyboard) {
        if (isGoingBack) {
            afterGoingBack = function () { chooseItem(item, row, byKeyboard); };
            return;
        }
        const next = { query: wanted.query, item: item };
        if (!panel.isWide()) openSheet(next, row);
        if (isLoading || itemIn(document) !== item) {
            show(next, { opensItem: true, byKeyboard: byKeyboard, failure: itemFailure });
            return;
        }
        clearStatusMessages();
        shown = Object.assign({}, shown, { item: item });
        settle();
        announceItem(byKeyboard);
    }

    function openSheet(next, row) {
        if (!isSheetAddress()) {
            window.history.replaceState(null, '', addressOf({ query: next.query, item: '' }));
            window.history.pushState({ sheet: true }, '', addressOf(next));
        }
        panel.open(row || document.getElementById('row-' + next.item) || document.getElementById('says'));
    }

    function leaveSheetAddress() {
        if (panel.isWide() || !isSheetAddress()) return;
        isGoingBack = true;
        window.history.back();
    }

    function followWidth() {
        if (!panel.isWide() && readAddress().item && wanted.item) openSheet(wanted);
        if (!isLoading) settle();
    }

    function followHistory() {
        const target = readAddress();
        const leavesSheet = !target.item && (isGoingBack || panel.isOpen());
        const next = afterGoingBack;
        isGoingBack = false;
        afterGoingBack = null;

        if (leavesSheet) {
            panel.close();
            shown = Object.assign({}, shown, { item: '' });
            if (isLoading) loadForClosedSheet();
            else settle();
            if (next) next();
        } else if (target.query !== shown.query) {
            window.location.reload();
        } else if (target.item !== shown.item && (target.item || panel.isWide())) {
            chooseAgain(target);
        } else if (target.item && !panel.isWide()) {
            openSheet(target);
            settle();
        }
    }

    /** The item of a closed sheet is still the one a wide window shows, but the address does not name it. */
    function loadForClosedSheet() {
        const item = wanted.item === itemIn(document) ? wanted.item : '';
        const failure = loadingOptions.opensItem ? listFailure : loadingOptions.failure;
        const options = Object.assign({}, loadingOptions, { opensItem: false, isClosed: true, failure: failure });
        show({ query: wanted.query, item: item }, options);
    }

    function loadAfterChange(change) {
        const item = wanted.item || itemIn(document);
        const removed = change.removed || {};
        const isRemoved = removed.item === item;
        show({ query: wanted.query, item: isRemoved ? '' : item }, {
            keepMessages: true, failure: change.failure, isClosed: !wanted.item, isRemoved: isRemoved, done: removed.done,
        });
    }

    function chooseAgain(target) {
        if (!panel.isWide()) openSheet(target);
        if (!isLoading && target.item && target.item === itemIn(document)) {
            shown = Object.assign({}, shown, { item: target.item });
            settle();
            return;
        }
        show(target, { opensItem: true, failure: itemFailure });
    }

    function applyFilters() {
        const item = panel.isWide() ? wanted.item : '';
        show({ query: queryOf(form), item: item }, { onlyIfListed: true, failure: listFailure });
    }

    if (form) {
        document.getElementById('send-filters').hidden = true;
        form.addEventListener('change', applyFilters);
        form.addEventListener('submit', function (event) {
            event.preventDefault();
            applyFilters();
        });
    }
    list.addEventListener('keydown', function (event) { pressedEnter = event.key === 'Enter'; });
    list.addEventListener('pointerdown', function () { pressedEnter = false; });
    list.addEventListener('click', function (event) {
        const row = event.target.closest('a.row');
        if (!row || opensElsewhere(event)) return;
        event.preventDefault();
        chooseItem(row.dataset.itemId, row, pressedEnter || event.detail === 0);
    });
    details.addEventListener('click', function (event) {
        if (!event.target.closest('button') || isLoading) return;
        shown = Object.assign({}, shown, { item: itemIn(document) });
        settle();
    });
    details.addEventListener('keydown', function (event) {
        if (event.key === 'Escape' && panel.isWide()) focusById('row-' + itemIn(document), 'says');
    });
    document.addEventListener('details-changed', function (event) {
        loadAfterChange(event.detail);
    });
    window.addEventListener('popstate', followHistory);

    if (shown.item && shown.item !== itemIn(document)) shown.item = '';
    if (shown.item && !panel.isWide()) openSheet(shown);
    markRow();

    function readAddress() {
        const query = new URLSearchParams(window.location.search);
        const item = query.get(kind) || '';
        query.delete(kind);
        return { query: query.toString(), item: item };
    }

    function itemIn(page) {
        const article = page.querySelector('#' + kind + '-details [data-item-id]');
        return article ? article.dataset.itemId : '';
    }
});

/** The address also changes without a new page from the server, and the link has to lead back to it. */
function pointSignInHere() {
    const link = document.querySelector('#sign-in-entry a');
    if (link) link.search = new URLSearchParams({ next: window.location.pathname + window.location.search }).toString();
}

function isSheetAddress() {
    return Boolean(window.history.state && window.history.state.sheet);
}

function opensElsewhere(event) {
    return event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
}

function queryOf(form) {
    const chosen = Array.from(new FormData(form)).filter(function (entry) { return entry[1] !== ''; });
    return new URLSearchParams(chosen).toString();
}

function readFilters(form) {
    return Array.from(form ? form.elements : []).map(function (control) {
        return { control: control, checked: control.checked, value: control.value };
    });
}

function restoreFilters(form, filters) {
    filters.forEach(function (filter) {
        filter.control.value = filter.value;
        filter.control.checked = filter.checked;
    });
    if (form) form.dispatchEvent(new Event('filters-restored'));
}
