/**
 * Keeps the gig list in step with its filters without leaving the page. Every choice asks the server
 * for the page at the new address and takes the parts marked data-live from the answer. Only the
 * newest request counts. When one fails, the filters return to what the list shows.
 */
document.addEventListener('DOMContentLoaded', function () {
    const form = document.getElementById('gig-filters');
    if (!form) return;

    const list = document.getElementById('gigs-list');
    let shown = { address: window.location.pathname + window.location.search, filters: readFilters(form) };
    let wanted = shown.address;
    let request = null;

    function show(address) {
        const filters = readFilters(form);
        const current = new AbortController();
        if (request) request.abort();
        request = current;
        wanted = address;
        list.setAttribute('aria-busy', 'true');

        fetch(address, { signal: current.signal })
            .then(function (response) {
                if (!response.ok) throw new Error('Status ' + response.status);
                return response.text();
            })
            .then(function (html) {
                if (request !== current) return;
                const answer = new DOMParser().parseFromString(html, 'text/html');
                if (answer.body.className !== document.body.className) {
                    window.location.assign(address);
                    return;
                }
                takeLiveParts(answer);
                shown = { address: address, filters: filters };
                list.removeAttribute('aria-busy');
                window.history.replaceState(null, '', address);
            })
            .catch(function () {
                if (request !== current) return;
                wanted = shown.address;
                restoreFilters(form, shown.filters);
                list.removeAttribute('aria-busy');
                showStatusMessage('status-message', 'Could not load the gigs. Please try again.', 'error');
            });
    }

    document.getElementById('send-filters').hidden = true;
    form.addEventListener('change', function () { show(addressOf(form)); });
    form.addEventListener('submit', function (event) {
        event.preventDefault();
        show(addressOf(form));
    });
    document.addEventListener('gig-changed', function () { show(wanted); });
    window.addEventListener('popstate', function () {
        if (window.location.pathname + window.location.search !== shown.address) window.location.reload();
    });
});

function addressOf(form) {
    const chosen = Array.from(new FormData(form)).filter(function (entry) { return entry[1] !== ''; });
    const query = new URLSearchParams(chosen).toString();
    return form.getAttribute('action') + (query ? '?' + query : '');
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

function takeLiveParts(answer) {
    const parts = Array.from(document.querySelectorAll('[data-live]')).map(function (part) {
        const fresh = answer.getElementById(part.id);
        if (!fresh) throw new Error('The answer has no ' + part.id);
        return { part: part, fresh: fresh };
    });
    const focused = document.activeElement;

    parts.forEach(function (pair) {
        if (pair.part.innerHTML !== pair.fresh.innerHTML) pair.part.replaceChildren(...pair.fresh.childNodes);
    });
    if (!focused.isConnected) focusAgain(focused.id);
}

function focusAgain(id) {
    const target = (id && document.getElementById(id)) || document.getElementById('says');
    target.focus({ preventScroll: true });
}
