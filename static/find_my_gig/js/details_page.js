/** Brings the full page of one gig or profile up to date after a change. */
document.addEventListener('DOMContentLoaded', function () {
    const load = createPageLoader();

    document.addEventListener('details-changed', function (event) {
        load(window.location.pathname)
            .then(takeLiveParts)
            .catch(function () {
                if (event.detail.failure) showMessage(event.detail.failure, 'error');
            })
            .then(endChanges);
    });
});
