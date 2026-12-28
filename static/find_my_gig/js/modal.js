/**
 * Opens a <dialog> above the page. Escape, a press beside it and every
 * [data-close] control inside close it. Tab stays inside while it is open,
 * and focus returns to the element given to open().
 */
function createModal(dialog) {
    let opener = null;
    let pressedBeside = false;

    const isBeside = function (event) {
        const box = dialog.getBoundingClientRect();
        return event.clientX < box.left || event.clientX > box.right
            || event.clientY < box.top || event.clientY > box.bottom;
    };

    dialog.querySelectorAll('[data-close]').forEach(function (control) {
        control.addEventListener('click', function () { dialog.close(); });
    });

    dialog.addEventListener('pointerdown', function (event) {
        pressedBeside = isBeside(event);
    });

    dialog.addEventListener('click', function (event) {
        if (pressedBeside && isBeside(event)) dialog.close();
        pressedBeside = false;
    });

    dialog.addEventListener('close', function () {
        if (opener) opener.focus();
    });

    document.addEventListener('keydown', function (event) {
        if (dialog.open && event.key === 'Tab') keepTabInside(dialog, event);
    });

    return {
        open: function (from) {
            opener = from;
            dialog.showModal();
        },
        close: function () { dialog.close(); },
    };
}

function keepTabInside(dialog, event) {
    const controls = Array.from(dialog.querySelectorAll(
        'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]'
    )).filter(function (control) { return control.getClientRects().length > 0; });
    const position = controls.indexOf(document.activeElement);
    const edge = event.shiftKey ? 0 : controls.length - 1;

    if (position !== -1 && position !== edge) return;
    event.preventDefault();
    const next = event.shiftKey ? controls[controls.length - 1] : controls[0];
    if (next) next.focus();
}
