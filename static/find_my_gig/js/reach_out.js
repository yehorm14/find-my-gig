/** The form in the profile of a musician with which a band sends its one message. */
const messageDrafts = new Map();

document.addEventListener('click', function (event) {
    const opener = event.target.closest('#reach-out');
    const cancel = event.target.closest('#reach-out-cancel');
    if (opener) showReachOutForm(opener, true);
    if (cancel) showReachOutForm(cancel, false);
});

document.addEventListener('mousedown', keepFocusOnSecondPress);

document.addEventListener('input', function (event) {
    if (event.target.id !== 'reach-out-message') return;
    messageDrafts.set(event.target.form.dataset.name, event.target.value);
    showMessageProblem(event.target, '');
});

document.addEventListener('submit', function (event) {
    if (event.target.id !== 'reach-out-form') return;
    event.preventDefault();
    sendMessage(event.target);
});

/** The second half of a double press lands beside the message, which would take the focus away from it. */
function keepFocusOnSecondPress(event) {
    if (isTooSoon() && event.target.closest('.acts') && event.target.id !== 'reach-out-message') event.preventDefault();
}

function showReachOutForm(pressed, isOpen) {
    const form = document.getElementById('reach-out-form');
    const opener = document.getElementById('reach-out');
    const message = document.getElementById('reach-out-message');
    rememberPress(changeKey(pressed));
    form.hidden = !isOpen;
    opener.hidden = isOpen;
    message.value = messageDrafts.get(form.dataset.name) || '';
    showMessageProblem(message, '');
    (isOpen ? message : opener).focus();
}

function sendMessage(form) {
    const message = document.getElementById('reach-out-message');
    const problem = messageProblem(message.value.trim(), Number(form.dataset.maxLength));
    showMessageProblem(message, problem);
    if (problem) message.focus();
    else sendChange(document.getElementById('reach-out-send'), 'Message sent to ' + form.dataset.name + '.', { message: message.value.trim() });
}

function messageProblem(words, maxLength) {
    const length = Array.from(words).length;
    if (!length) return 'Write a message first.';
    return length > maxLength ? 'Your message has ' + length + ' characters. Up to ' + maxLength + ' fit.' : '';
}

function showMessageProblem(message, problem) {
    const error = document.getElementById('reach-out-error');
    error.textContent = problem;
    error.hidden = !problem;
    if (problem) message.setAttribute('aria-invalid', 'true');
    else message.removeAttribute('aria-invalid');
}
