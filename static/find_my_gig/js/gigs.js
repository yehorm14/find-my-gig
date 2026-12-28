const GIG_ACTION_DONE = {
    apply: 'Application submitted!',
    withdraw: 'Application withdrawn.',
    save: 'Gig saved!',
    unsave: 'Removed from saved.',
};

const repeatedPressTime = 600;
const gigChanges = new Map();
let lastPress = { at: -Infinity, key: '' };

document.addEventListener('click', dropRepeatedPress, true);

document.addEventListener('keydown', function (event) {
    if (event.key === 'Enter' && event.repeat && event.target.closest('[data-gig-action]')) event.preventDefault();
});

document.addEventListener('click', function (event) {
    const button = event.target.closest('[data-gig-action]');
    if (button) changeGig(button);
});

/**
 * An action puts the opposite button in the same place. The second half of a double press would undo the
 * first, so presses in the details count again only a moment after the details have changed. Pressing the
 * same button on and on makes that moment longer.
 */
function dropRepeatedPress(event) {
    const control = event.target.closest('#gig-details a, #gig-details button');
    if (!control) return;
    const key = changeKey(control);
    const isTooSoon = performance.now() - lastPress.at < repeatedPressTime;
    if (!isTooSoon && !gigChanges.has(key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (key === lastPress.key) rememberPress(key);
}

function changeKey(control) {
    return control.closest('[data-gig-id]').dataset.gigId + ' ' + control.id;
}

function rememberPress(key) {
    lastPress = { at: performance.now(), key: key };
}

/**
 * Sends the action of a button, then "gig-changed" so that the page is loaded again and every part of it
 * agrees with the server. The page calls endGigChanges after that. Until then the button takes no press.
 */
function changeGig(button) {
    const action = button.dataset.gigAction;
    const key = changeKey(button);
    const isWanted = action !== 'withdraw' || confirm('Are you sure you want to withdraw your application?');
    rememberPress(key);
    if (!isWanted) return;

    gigChanges.set(key, 'sent');
    button.dataset.sending = 'true';
    clearStatusMessages();
    fetch(button.dataset.url, {
        method: 'POST',
        headers: { 'X-CSRFToken': getCookie('csrftoken'), 'Content-Type': 'application/json' }
    })
    .then(res => readJson(res))
    .then(data => {
        gigChanges.set(key, 'answered');
        if (data.success) {
            showMessage(GIG_ACTION_DONE[action], 'success');
            tellGigChanged('This was saved, but the page could not be updated. Reload it to see the change.');
        } else {
            showMessage(failureMessage(data), 'error');
            tellGigChanged('');
        }
    })
    .catch(() => {
        gigChanges.set(key, 'answered');
        endGigChanges();
        showMessage('Could not reach the site. Reload the page to see whether this was saved.', 'error');
    });
}

/**
 * Gives back the buttons of the changes that the server has answered. Call it when the page shows them,
 * or could not be updated.
 */
function endGigChanges() {
    const answered = Array.from(gigChanges.keys()).filter(key => gigChanges.get(key) === 'answered');
    if (!answered.length) return;
    answered.forEach(key => gigChanges.delete(key));
    document.querySelectorAll('[data-sending]').forEach(button => {
        if (answered.includes(changeKey(button))) delete button.dataset.sending;
    });
    rememberPress(answered.includes(lastPress.key) ? lastPress.key : answered.at(-1));
}

function tellGigChanged(failure) {
    document.dispatchEvent(new CustomEvent('gig-changed', { detail: { failure: failure } }));
}

document.addEventListener('DOMContentLoaded', function () {

    const sendInterestBtn = document.getElementById('send-interest-btn');
    if (sendInterestBtn) {
        sendInterestBtn.addEventListener('click', function () {
            const musicianId = this.dataset.musicianId;
            const message = document.getElementById('interest-message').value.trim();

            if (!message) {
                alert("Please write a message first.");
                return;
            }

            fetch(`/musicians/${musicianId}/send-interest/`, {
                method: 'POST',
                headers: { 'X-CSRFToken': getCookie('csrftoken'), 'Content-Type': 'application/json' },
                body: JSON.stringify({ message: message })
            })
            .then(res => readJson(res))
            .then(data => {
                if (data.success) {
                    const modalElement = document.getElementById('interestModal');
                    if(modalElement) {
                        const modal = bootstrap.Modal.getInstance(modalElement);
                        modal.hide();
                    }
                    showStatusMessage('status-message', 'Message sent successfully!', 'success');
                } else {
                    alert(failureMessage(data));
                }
            })
            .catch(() => alert('Network error.'));
        });
    }

});

let mapScript = null;

document.addEventListener('click', function (event) {
    const button = event.target.closest('[data-show-map]');
    if (button && !button.dataset.loading) showMap(button);
});

/**
 * Google counts every map that is drawn, so beside the list and in the sheet a map is drawn, and Google's
 * script loaded, only for a press on its button. The script calls initMap when it is ready.
 */
function showMap(button) {
    button.dataset.loading = 'true';
    button.textContent = 'Loading the map';
    delete button.nextElementSibling.dataset.waits;
    clearStatusMessages();
    if (window.google && window.google.maps) initMap();
    else if (!mapScript) loadMapScript(button.dataset.showMap);
}

function loadMapScript(address) {
    mapScript = document.createElement('script');
    mapScript.src = address;
    mapScript.addEventListener('error', function () {
        mapScript.remove();
        mapScript = null;
        document.querySelectorAll('.gig-mini-map:not([data-waits])').forEach(offerMapAgain);
    });
    document.head.append(mapScript);
}

function offerMapAgain(mapDiv) {
    const button = mapDiv.previousElementSibling;
    mapDiv.dataset.waits = '';
    delete button.dataset.loading;
    button.textContent = 'Show map';
    showMessage('Could not load the map. Please try again.', 'error');
}

function initMap() {
    const mapElements = document.querySelectorAll('.gig-mini-map:not([data-waits]), .gig-map-large');

    mapElements.forEach((mapDiv) => {
        const lat = parseFloat(mapDiv.getAttribute('data-lat'));
        const lng = parseFloat(mapDiv.getAttribute('data-lng'));
        const title = mapDiv.getAttribute('data-title');

        if (!isNaN(lat) && !isNaN(lng) && !mapDiv.dataset.drawn) {
            const location = { lat: lat, lng: lng };
            mapDiv.dataset.drawn = 'true';
            mapDiv.hidden = false;
            replaceMapButton(mapDiv);
            const map = new google.maps.Map(mapDiv, {
                zoom: 14,
                center: location,
                disableDefaultUI: true 
            });
            new google.maps.Marker({ position: location, map: map, title: title });
        }
    });
}
window.initMap = initMap;

function replaceMapButton(mapDiv) {
    const button = mapDiv.previousElementSibling;
    if (!button || !button.matches('[data-show-map]')) return;
    if (document.activeElement === button) mapDiv.focus({ preventScroll: true });
    button.remove();
}
