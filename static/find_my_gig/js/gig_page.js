/** Brings the full page of one gig up to date after a change. */
document.addEventListener('DOMContentLoaded', function () {
    const load = createPageLoader();

    document.addEventListener('gig-changed', function (event) {
        load(window.location.pathname)
            .then(takeLiveParts)
            .catch(function () {
                if (event.detail.failure) showMessage(event.detail.failure, 'error');
            })
            .then(endGigChanges);
    });
});
