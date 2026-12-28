function fieldError(input) {
    return document.getElementById(input.id + '_error');
}

function fieldsWithErrorText(form) {
    return Array.from(form.elements).filter(input => input.id && fieldError(input));
}

function setFieldError(input, message) {
    const error = fieldError(input);
    const described = (input.getAttribute('aria-describedby') || '').split(' ').filter(id => id && id !== error.id);
    if (message) described.push(error.id);
    error.textContent = message;
    error.hidden = !message;
    setOrRemove(input, 'aria-describedby', described.join(' '));
    setOrRemove(input, 'aria-invalid', message ? 'true' : '');
}

function setOrRemove(element, name, value) {
    if (value) element.setAttribute(name, value);
    else element.removeAttribute(name);
}

/**
 * Shows each message next to the field with that name, clears the other fields
 * and moves focus to the first wrong one. Returns whether there was any.
 */
function showFieldErrors(form, messages) {
    const fields = fieldsWithErrorText(form);
    fields.forEach(input => setFieldError(input, messages[input.name] || ''));
    const firstWrong = fields.find(input => messages[input.name]);
    if (firstWrong) firstWrong.focus();
    return Boolean(firstWrong);
}

/** Shows a failure answer {errors: {name: [messages]}}: next to the fields, or as a sentence if it names none. */
function showRefusal(form, answer) {
    const messages = Object.entries(answer.errors || {}).map(([name, reasons]) => [name, reasons.join(' ')]);
    if (!showFieldErrors(form, Object.fromEntries(messages))) showMessage(failureMessage(answer), 'error');
}

function isEmpty(input) {
    const isPassword = /password$/.test(input.getAttribute('autocomplete'));
    return !(isPassword ? input.value : input.value.trim());
}

/**
 * Returns the message of every visible field that must be filled in and is not.
 */
function emptyFieldMessages(form) {
    const empty = fieldsWithErrorText(form).filter(input =>
        input.dataset.required && input.getClientRects().length && isEmpty(input));
    return Object.fromEntries(empty.map(input => [input.name, input.dataset.required]));
}

document.addEventListener('input', function (event) {
    const input = event.target;
    if (input.getAttribute('aria-invalid') === 'true' && fieldError(input)) setFieldError(input, '');
});
