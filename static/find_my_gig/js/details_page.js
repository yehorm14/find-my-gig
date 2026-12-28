/** Brings a page without a chosen item up to date after a change, such as the page of one gig or the inbox. */
document.addEventListener('DOMContentLoaded', function () {
    const load = createPageLoader();

    document.addEventListener('details-changed', function (event) {
        load(window.location.pathname + window.location.search)
            .then(takeLiveParts)
            .catch(function () {
                if (event.detail.failure) showMessage(event.detail.failure, 'error');
            })
            .then(endChanges);
    });
});
