document.addEventListener('DOMContentLoaded', function () {
    const button = document.getElementById('menu-button');
    const menu = document.getElementById('menu');

    const wasOpen = isOpenPopover(menu);
    takeOverFromPopover(button, menu);
    const modal = createModal(menu);
    if (wasOpen) modal.open(button);
    button.addEventListener('click', function (event) {
        if (!isRepeatedClick(event)) modal.open(button);
    });
    tuckAwayWhileReadingDown(button);
});

function isOpenPopover(menu) {
    return 'popover' in menu && menu.matches(':popover-open');
}

function takeOverFromPopover(button, menu) {
    menu.removeAttribute('popover');
    button.removeAttribute('popovertarget');
    menu.querySelectorAll('[data-close]').forEach(function (control) {
        control.removeAttribute('popovertarget');
    });
}

function tuckAwayWhileReadingDown(button) {
    const tremble = 6;
    const topOfPage = 80;
    let last = window.scrollY;

    window.addEventListener('scroll', function () {
        const now = window.scrollY;
        if (Math.abs(now - last) <= tremble) return;
        button.toggleAttribute('data-tucked', now > last && now > topOfPage);
        last = now;
    }, { passive: true });
}
