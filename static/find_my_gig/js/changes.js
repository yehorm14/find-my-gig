/**
 * Sends a change to the server from a button in the details of a gig or profile, once for each press that
 * counts, and tells the page to load again.
 */
const repeatedPressTime = 600;
const changes = new Map();
let lastPress = { at: -Infinity, key: '' };

document.addEventListener('click', dropRepeatedPress, true);

document.addEventListener('keydown', function (event) {
    if (event.key === 'Enter' && event.repeat && event.target.closest('.detail button')) event.preventDefault();
});

/**
 * An action puts the opposite button in the same place. The second half of a double press would undo the
 * first, so presses in the details count again only a moment after the details have changed. Pressing the
 * same button on and on makes that moment longer.
 */
function dropRepeatedPress(event) {
    const control = event.target.closest('.detail a, .detail button');
    if (!control) return;
    const key = changeKey(control);
    if (!isTooSoon() && !changes.has(key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (key === lastPress.key) rememberPress(key);
}

function isTooSoon() {
    return performance.now() - lastPress.at < repeatedPressTime;
}

function changeKey(control) {
    return control.closest('[data-item-id]').dataset.itemId + ' ' + control.id;
}

function rememberPress(key) {
    lastPress = { at: performance.now(), key: key };
}

/**
 * Posts to data-url of a button, with body as JSON if there is one, and says done or the reason of a refusal.
 * Then it sends "details-changed" so that the page is loaded again and every part of it agrees with the
 * server. The page calls endChanges after that. Until then the button takes no press.
 */
function sendChange(button, done, body) {
    const key = changeKey(button);
    rememberPress(key);
    changes.set(key, 'sent');
    button.dataset.sending = 'true';
    clearStatusMessages();
    fetch(button.dataset.url, {
        method: 'POST',
        headers: { 'X-CSRFToken': getCookie('csrftoken'), 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body)
    })
    .then(res => readJson(res))
    .then(data => {
        changes.set(key, 'answered');
        if (data.success) {
            showMessage(done, 'success');
            tellDetailsChanged('This was saved, but the page could not be updated. Reload it to see the change.');
        } else {
            showMessage(failureMessage(data), 'error');
            tellDetailsChanged('');
        }
    })
    .catch(() => {
        changes.set(key, 'answered');
        endChanges();
        showMessage('Could not reach the site. Reload the page to see whether this was saved.', 'error');
    });
}

/**
 * Gives back the buttons of the changes that the server has answered. Call it when the page shows them,
 * or could not be updated.
 */
function endChanges() {
    const answered = Array.from(changes.keys()).filter(key => changes.get(key) === 'answered');
    if (!answered.length) return;
    answered.forEach(key => changes.delete(key));
    document.querySelectorAll('[data-sending]').forEach(button => {
        if (answered.includes(changeKey(button))) delete button.dataset.sending;
    });
    rememberPress(answered.includes(lastPress.key) ? lastPress.key : answered.at(-1));
}

function tellDetailsChanged(failure) {
    document.dispatchEvent(new CustomEvent('details-changed', { detail: { failure: failure } }));
}
