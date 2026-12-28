/** The form on the page Post a gig. */
const postingTimeLimit = 30000;

document.addEventListener('DOMContentLoaded', function () {
    const form = document.getElementById('post-gig');
    const title = form.elements.title;
    title.addEventListener('input', () => showTitleLength(title));
    window.addEventListener('pageshow', () => showTitleLength(title));
    showTitleLength(title);

    form.addEventListener('submit', function (event) {
        event.preventDefault();
        if (refuseRepeatedSend(form) || showFieldErrors(form, emptyFieldMessages(form))) return;
        postGig(form);
    });
});

function showTitleLength(title) {
    document.getElementById(title.id + '_helptext').textContent = `${title.value.length} of ${title.maxLength}`;
}

function postGig(form) {
    startSending(form, postingTimeLimit);
    clearStatusMessages();
    showProgress('Posting your gig. This can take a few seconds.');
    fetch(form.dataset.url, {
        method: 'POST',
        headers: { 'X-CSRFToken': getCookie('csrftoken'), 'Content-Type': 'application/json' },
        body: JSON.stringify(gigIn(form)),
        signal: AbortSignal.timeout(postingTimeLimit)
    })
    .then(response => response.status < 500 ? readJson(response) : Promise.reject(new Error('No clear answer')))
    .then(answer => answer.success ? leaveForMyGigs(form) : showRefusal(form, answer))
    .catch(function () {
        stopPosting(form);
        showMessage('We could not confirm that your gig was posted. Look in My gigs before you try again.', 'error');
    });
}

function gigIn(form) {
    const fields = new FormData(form);
    fields.delete('csrfmiddlewaretoken');
    return Object.fromEntries(fields);
}

/** Empties the form, so that stopping the next page or going back cannot post the same gig again. */
function leaveForMyGigs(form) {
    form.reset();
    showTitleLength(form.elements.title);
    startSending(form, sendOnceTime);
    showProgress('Your gig is posted. Opening My gigs.');
    window.location.href = form.dataset.done;
}

function showRefusal(form, answer) {
    stopPosting(form);
    const messages = Object.entries(answer.errors || {}).map(([name, reasons]) => [name, reasons.join(' ')]);
    if (!showFieldErrors(form, Object.fromEntries(messages))) showMessage(failureMessage(answer), 'error');
}

function stopPosting(form) {
    endSending(form);
    showProgress('');
}

function showProgress(words) {
    document.getElementById('post-gig-progress').textContent = words;
}
