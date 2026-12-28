window.addEventListener('pageshow', function (event) {
    if (!document.body.hasAttribute('data-reload-on-return')) return;
    const visit = performance.getEntriesByType('navigation')[0];
    if (event.persisted || (visit && visit.type === 'back_forward')) window.location.reload();
});

document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('[data-go-back]').forEach(function (link) {
        link.addEventListener('click', function (event) {
            if (window.history.length < 2) return;
            event.preventDefault();
            window.history.back();
        });
    });
});
