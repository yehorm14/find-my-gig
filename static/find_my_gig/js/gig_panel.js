/**
 * The place where the details of a gig are shown: beside the list from 960 px wide, in a sheet from the
 * bottom below that. There is one panel, which moves between the two, so nothing in the page is doubled.
 * onClose runs when the sheet has closed, onResize when the width has crossed 960 px.
 */
function createGigPanel(onClose, onResize) {
    const slowAfter = 400;
    const wide = window.matchMedia('(min-width: 960px)');
    const side = document.getElementById('gig-side');
    const sheet = document.getElementById('gig-sheet');
    const panel = document.getElementById('gig-panel');
    const details = document.getElementById('gig-details');
    const loading = document.getElementById('gig-loading');
    const modal = createModal(sheet);
    let opener = null;
    let slow = null;

    function place() {
        (wide.matches ? side : sheet).append(panel);
    }

    function say(words, className) {
        loading.textContent = words;
        loading.className = className;
    }

    sheet.addEventListener('close', function () {
        if (sheet.open) return;
        if (!opener.isConnected) focusById(opener.id, 'says');
        onClose();
    });

    wide.addEventListener('change', function () {
        place();
        if (sheet.open) sheet.close();
        onResize();
    });

    place();

    return {
        isWide: function () { return wide.matches; },
        isOpen: function () { return sheet.open; },
        open: function (from) {
            if (sheet.open) return;
            opener = from;
            modal.open(from);
        },
        close: function () { if (sheet.open) sheet.close(); },
        startLoading: function () {
            details.inert = true;
            details.setAttribute('aria-busy', 'true');
            clearTimeout(slow);
            slow = setTimeout(function () { say('Loading the gig', 'hint'); }, slowAfter);
        },
        stopLoading: function () {
            details.inert = false;
            details.removeAttribute('aria-busy');
            clearTimeout(slow);
            say('', 'sr');
        },
        announce: function (title) {
            side.scrollTop = 0;
            sheet.scrollTop = 0;
            say('Showing ' + title, 'sr');
        },
    };
}
