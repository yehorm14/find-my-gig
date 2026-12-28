/** The page with a person's own profile: the form, its picture and links, and deleting the account. */
const profileTimeLimit = 60000;

document.addEventListener('DOMContentLoaded', function () {
    const form = document.getElementById('profile-form');
    const links = createMediaState();
    form.elements.profile_picture.addEventListener('change', () => showChosenPicture(form.elements.profile_picture));
    if (form.elements.media_links) prepareLinks(form.elements.media_links, links);

    form.addEventListener('submit', function (event) {
        event.preventDefault();
        if (refuseRepeatedSend(form)) return;
        const typedLink = form.elements.media_links;
        const wrongLink = typedLink ? linkProblem(typedLink) : '';
        if (showFieldErrors(form, { ...emptyFieldMessages(form), ...(wrongLink && { media_links: wrongLink }) })) return;
        if (typedLink && typedLink.value.trim()) addLink(typedLink, links);
        saveProfile(form, links);
    });
    document.getElementById('delete-account').addEventListener('click', askAndDeleteAccount);
});

function saveProfile(form, links) {
    const edits = links.snapshot();
    const picture = form.elements.profile_picture.files[0];
    const sent = valuesIn(form);
    const refusedPicture = form.elements.profile_picture.dataset.refused;
    delete form.elements.profile_picture.dataset.refused;
    startSending(form, profileTimeLimit);
    clearStatusMessages();
    showSaving('Saving your profile.');
    postFromProfile(form.dataset.url, profileIn(form, edits))
        .then(function (answer) {
            stopSaving(form);
            if (!answer.success) return showRefusal(form, answer);
            showSavedLinks(links.commit(edits, answer.media_links));
            const isAllSaved = valuesIn(form) === sent && !links.hasChanges();
            if (picture && form.elements.profile_picture.files[0] === picture) form.elements.profile_picture.value = '';
            showMessage(savedWords(isAllSaved, refusedPicture), 'success');
            return updateDetails();
        })
        .catch(function () {
            stopSaving(form);
            showMessage('We could not confirm that your profile was saved. Everything you typed is still here. Press Save profile again.', 'error');
        });
}

function savedWords(isAllSaved, refusedPicture) {
    if (!isAllSaved) return 'Saved without your latest changes. Press Save profile again to save them too.';
    return refusedPicture ? `Profile saved, but not the picture. ${refusedPicture}` : 'Profile saved.';
}

/** Resolves to the JSON answer. Rejects when there is none, so that nobody is told that it worked or failed. */
function postFromProfile(address, body) {
    return fetch(address, {
        method: 'POST',
        headers: { 'X-CSRFToken': getCookie('csrftoken'), 'Accept': 'application/json' },
        body: body,
        signal: AbortSignal.timeout(profileTimeLimit)
    }).then(response => response.status < 500 ? readJson(response) : Promise.reject(new Error('No clear answer')));
}

function profileIn(form, edits) {
    const fields = new FormData(form);
    fields.set('media_links', JSON.stringify(edits.links.map(link => link.url)));
    fields.set('delete_media', JSON.stringify(edits.deletes));
    return fields;
}

function valuesIn(form) {
    return JSON.stringify(Array.from(new FormData(form), ([name, value]) => [name, value.name ?? value]));
}

function stopSaving(form) {
    endSending(form);
    showSaving('');
}

function showSaving(words) {
    document.getElementById('profile-progress').textContent = words;
}

function updateDetails() {
    return createPageLoader()(window.location.pathname).then(takeLiveParts).catch(function () {
        showMessage('Your profile was saved, but this page could not be updated. Reload it to see the change.', 'error');
    });
}

/** Shows the chosen picture before it is saved. A file that cannot be used is taken out again and explained. */
function showChosenPicture(input) {
    const preview = document.getElementById('picture-preview');
    const file = input.files[0];
    setFieldError(input, '');
    delete input.dataset.refused;
    if (!file) return showSavedPicture(preview);
    if (file.size > Number(input.dataset.maxSize)) return refusePicture(input, preview, input.dataset.tooLarge);

    const address = URL.createObjectURL(file);
    const isStillChosen = () => input.files[0] === file;
    preview.onload = () => URL.revokeObjectURL(address);
    preview.onerror = function () {
        URL.revokeObjectURL(address);
        if (isStillChosen()) refusePicture(input, preview, input.dataset.unreadable);
    };
    preview.src = address;
}

function refusePicture(input, preview, message) {
    input.value = '';
    input.dataset.refused = message;
    showSavedPicture(preview);
    setFieldError(input, message);
}

function showSavedPicture(preview) {
    const saved = document.querySelector('#profile-details .face');
    preview.onload = preview.onerror = null;
    preview.src = saved ? saved.src : preview.dataset.placeholder;
}

function prepareLinks(input, links) {
    const list = document.getElementById('own-links');

    document.getElementById('add-link').addEventListener('click', () => addTypedLink(input, links));
    input.addEventListener('keydown', function (event) {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        addTypedLink(input, links);
    });
    list.addEventListener('click', function (event) {
        const button = event.target.closest('[data-link-id]');
        if (button) removeLink(button, input, links);
    });
}

function addTypedLink(input, links) {
    const problem = input.value.trim() ? linkProblem(input) : 'Paste a link first.';
    setFieldError(input, problem);
    if (!problem) addLink(input, links);
    if (!problem) showMessage('Link added. Press Save profile to keep it.', 'success');
    input.focus();
}

/** What is wrong with the typed link, or nothing. The server checks it again. */
function linkProblem(input) {
    const address = input.value.trim();
    if (address && !/^https?:\/\/[^\s/]+\.\S+$/i.test(address)) return input.dataset.wrong;
    return ownLinkRows().some(row => addressIn(row).textContent === address) ? 'This link is already in your list.' : '';
}

function addLink(input, links) {
    const address = input.value.trim();
    const row = document.getElementById('new-link').content.firstElementChild.cloneNode(true);
    addressIn(row).textContent = addressIn(row).href = address;
    row.querySelector('.sr').textContent = ' ' + address;
    row.querySelector('[data-link-id]').dataset.linkId = links.addPending(address);
    document.getElementById('own-links').append(row);
    input.value = '';
    showWhetherLinks();
}

function removeLink(button, input, links) {
    const row = button.closest('li');
    const neighbour = row.nextElementSibling || row.previousElementSibling;
    const isSaved = !links.isPending(button.dataset.linkId);
    links.remove(button.dataset.linkId);
    row.remove();
    showWhetherLinks();
    (neighbour ? neighbour.querySelector('[data-link-id]') : input).focus();
    showMessage(isSaved ? 'Link removed. Press Save profile to keep it that way.' : 'Link removed.', 'success');
}

function showSavedLinks(results) {
    results.filter(result => result.saved).forEach(function (result) {
        const button = document.querySelector(`[data-link-id="${result.pendingId}"]`);
        if (!button) return;
        button.dataset.linkId = result.saved.id;
        button.closest('li').querySelector('[data-unsaved]').remove();
    });
}

function ownLinkRows() {
    return Array.from(document.getElementById('own-links').children);
}

function addressIn(row) {
    return row.querySelector('[data-address]');
}

function showWhetherLinks() {
    document.getElementById('no-links').hidden = ownLinkRows().length > 0;
}

function askAndDeleteAccount(event) {
    const button = event.currentTarget;
    if ('sending' in button.dataset || isRepeatedClick(event) || !confirm(button.dataset.question)) return;
    button.dataset.sending = 'true';
    clearStatusMessages();
    postFromProfile(button.dataset.url)
        .then(function (answer) {
            if (answer.success) {
                window.location.href = button.dataset.next;
                return;
            }
            delete button.dataset.sending;
            showMessage(failureMessage(answer), 'error');
        })
        .catch(function () {
            delete button.dataset.sending;
            showMessage('We could not confirm that your account was deleted. Reload the page to see whether it is still there.', 'error');
        });
}
