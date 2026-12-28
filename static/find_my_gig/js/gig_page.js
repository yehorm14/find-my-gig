/** Brings the full page of one gig up to date after a change. */
document.addEventListener('DOMContentLoaded', function () {
    const load = createPageLoader();

    document.addEventListener('gig-changed', function (event) {
        load(window.location.pathname)
            .then(function (page) {
                takeLiveParts(page);
                drawMaps();
            })
            .catch(function () {
                if (event.detail.failure) showMessage(event.detail.failure, 'error');
            });
    });
});
