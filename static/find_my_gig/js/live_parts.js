/**
 * Brings the parts of a page marked data-live up to date from a freshly loaded copy of a page, so that
 * one template serves the first visit and every change after it.
 */

/**
 * Returns load(address), which resolves to the page there as a document. Only the newest call counts:
 * an older one is dropped and never settles. When the session has ended, the browser goes to the address.
 */
function createPageLoader() {
    let newest = null;

    return function load(address) {
        const current = new AbortController();
        const never = new Promise(function () {});
        if (newest) newest.abort();
        newest = current;

        return fetch(address, { signal: current.signal })
            .then(function (response) {
                if (!response.ok) throw new Error('Status ' + response.status);
                return response.text();
            })
            .then(function (html) {
                if (newest !== current) return never;
                const page = new DOMParser().parseFromString(html, 'text/html');
                if (page.body.className === document.body.className) return page;
                window.location.assign(address);
                return never;
            }, function (error) {
                if (newest !== current) return never;
                throw error;
            });
    };
}

/**
 * Elements with the same data-keep in the old and the new part stay as they are. When the focused element
 * is replaced, the focus goes to its successor with the same id, or to the one named by data-focus-instead.
 * A control of another gig or person is no successor, even with the same id.
 */
function takeLiveParts(page) {
    const pairs = Array.from(document.querySelectorAll('[data-live]')).map(function (part) {
        const fresh = page.getElementById(part.id);
        if (!fresh) throw new Error('The answer has no ' + part.id);
        return { part: part, fresh: fresh };
    });
    const focused = document.activeElement;
    const focusedPart = pairs.map(function (pair) { return pair.part; })
        .find(function (part) { return part.contains(focused); });

    pairs.forEach(function (pair) {
        if (pair.part.innerHTML === pair.fresh.innerHTML) return;
        keepMarkedElements(pair.part, pair.fresh);
        pair.part.replaceChildren(...pair.fresh.childNodes);
    });
    if (focusedPart && document.activeElement !== focused) {
        const successor = focused.id && document.getElementById(focused.id);
        const isSuccessor = successor && ownerOf(successor) === ownerOf(focused);
        focusById(isSuccessor ? focused.id : focusedPart.dataset.focusInstead);
    }
}

function ownerOf(element) {
    const owner = element.closest('[data-item-id]');
    return owner ? owner.dataset.itemId : '';
}

function keepMarkedElements(part, fresh) {
    fresh.querySelectorAll('[data-keep]').forEach(function (replacement) {
        const kept = Array.from(part.querySelectorAll('[data-keep]')).find(function (element) {
            return element.dataset.keep === replacement.dataset.keep;
        });
        if (kept) replacement.replaceWith(kept);
    });
}

function focusById(id, insteadId) {
    const target = (id && document.getElementById(id)) || document.getElementById(insteadId);
    if (target) target.focus({ preventScroll: true });
}
