const PASSWORD_MIN_LENGTH = 8;

function emailMessages(form) {
    const wrong = Array.from(form.querySelectorAll('input[type=email]')).filter(input => input.validity.typeMismatch);
    return Object.fromEntries(wrong.map(input => [input.name, 'Enter a valid email address.']));
}

function newPasswordMessages(form) {
    const [password, again] = form.querySelectorAll('input[autocomplete=new-password]');
    if (!password) return {};
    const messages = {};
    if (password.value.length < PASSWORD_MIN_LENGTH) {
        messages[password.name] = `This password is too short. It must contain at least ${PASSWORD_MIN_LENGTH} characters.`;
    }
    if (again.value !== password.value) messages[again.name] = 'The two password fields didn’t match.';
    return messages;
}

function hideBandNameFromMusicians(form, musician) {
    const bandName = document.getElementById('band-name-field');
    const update = () => { bandName.hidden = musician.checked; };
    form.addEventListener('change', update);
    window.addEventListener('pageshow', update);
    update();
}

document.addEventListener('DOMContentLoaded', function () {
    const musician = document.getElementById('radio-musician');
    if (musician) hideBandNameFromMusicians(musician.form, musician);

    document.querySelectorAll('form[data-check]').forEach(function (form) {
        let isSending = false;
        form.addEventListener('submit', function (event) {
            const messages = { ...emailMessages(form), ...newPasswordMessages(form), ...emptyFieldMessages(form) };
            if (isSending || showFieldErrors(form, messages)) event.preventDefault();
            else isSending = true;
        });
        window.addEventListener('pageshow', function (event) {
            if (event.persisted) isSending = false;
        });
    });

    document.querySelectorAll('[data-show-password]').forEach(function (box) {
        const password = box.form.elements.password;
        box.closest('label').hidden = false;
        box.addEventListener('change', function () {
            password.type = box.checked ? 'text' : 'password';
        });
    });
});
