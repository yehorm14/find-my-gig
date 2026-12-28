/**
 * Sends a form once, however often its button is pressed. A form marked data-send-once gets this by itself.
 * A form can be sent again after a while, because no event tells a page that a person stopped the next one
 * from loading.
 */
const sendOnceTime = 8000;
const doublePressTime = 1000;
const formsBeingSent = new Map();

document.addEventListener('submit', function (event) {
    if (event.defaultPrevented || !('sendOnce' in event.target.dataset)) return;
    if (refuseRepeatedSend(event.target)) event.preventDefault();
    else startSending(event.target, sendOnceTime);
});

window.addEventListener('pageshow', function (event) {
    if (event.persisted) Array.from(formsBeingSent.keys()).forEach(endSending);
});

function startSending(form, time) {
    endSending(form);
    formsBeingSent.set(form, { since: performance.now(), timer: setTimeout(endSending, time, form) });
    sendButton(form).dataset.sending = 'true';
}

function endSending(form) {
    if (!formsBeingSent.has(form)) return;
    clearTimeout(formsBeingSent.get(form).timer);
    formsBeingSent.delete(form);
    delete sendButton(form).dataset.sending;
}

/** Whether the form is still being sent. Says so, unless this is the second half of a double press. */
function refuseRepeatedSend(form) {
    const sending = formsBeingSent.get(form);
    if (!sending) return false;
    if (performance.now() - sending.since > doublePressTime) {
        showMessage('This is still being sent. If nothing happens, try again in a few seconds.', 'success');
    }
    return true;
}

function sendButton(form) {
    return form.querySelector('button:not([type=button])');
}
