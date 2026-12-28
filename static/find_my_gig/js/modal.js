/**
 * Opens a <dialog> above the page. Escape, a press beside it and every
 * [data-close] control inside close it. Tab stays inside while it is open,
 * and focus returns to the element given to open(). The second half of a
 * double click or double tap on the opener does not close it.
 */
function createModal(dialog) {
    let opener = null;
    let pressedBeside = false;
    let openedAt = 0;

    const isBeside = function (event) {
        const box = dialog.getBoundingClientRect();
        return event.clientX < box.left || event.clientX > box.right
            || event.clientY < box.top || event.clientY > box.bottom;
    };

    const isSecondPress = function (event) {
        const doubleTapTime = 500;
        return isRepeatedClick(event)
            || (event.detail === 1 && event.timeStamp - openedAt < doubleTapTime);
    };

    dialog.querySelectorAll('[data-close]').forEach(function (control) {
        control.addEventListener('click', function (event) {
            if (!isSecondPress(event)) dialog.close();
        });
    });

    dialog.addEventListener('pointerdown', function (event) {
        pressedBeside = isBeside(event);
    });

    dialog.addEventListener('click', function (event) {
        if (pressedBeside && isBeside(event) && !isSecondPress(event)) dialog.close();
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
            openedAt = performance.now();
            dialog.showModal();
        },
        close: function () { dialog.close(); },
    };
}

function isRepeatedClick(event) {
    return event.detail > 1;
}

function keepTabInside(dialog, event) {
    if (event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const stops = tabStops(dialog);
    if (!stops.length) return;

    const position = stops.indexOf(document.activeElement);
    const last = stops.length - 1;
    const previous = position > 0 ? position - 1 : last;
    const next = position < last ? position + 1 : 0;
    stops[event.shiftKey ? previous : next].focus();
}

function tabStops(dialog) {
    const controls = Array.from(dialog.querySelectorAll(
        'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]'
    )).filter(function (control) {
        return control.tabIndex >= 0 && control.getClientRects().length > 0;
    });
    return controls.filter(function (control) {
        return control.type !== 'radio' || control === radioTabStop(control, controls);
    });
}

function radioTabStop(radio, controls) {
    const group = controls.filter(function (other) {
        return other === radio
            || (other.type === 'radio' && radio.name && other.name === radio.name && other.form === radio.form);
    });
    return group.find(function (other) { return other === document.activeElement; })
        || group.find(function (other) { return other.checked; })
        || group[0];
}
