const GIG_ACTION_DONE = {
    apply: 'Application submitted!',
    withdraw: 'Application withdrawn.',
    save: 'Gig saved!',
    unsave: 'Removed from saved.',
};

document.addEventListener('click', function (event) {
    const button = event.target.closest('[data-gig-action]');
    if (button && !button.dataset.sending) changeGig(button);
});

/**
 * Sends the action of a button, then "gig-changed" so that the page is loaded again and every part of it
 * agrees with the server. The button takes no second press until then.
 */
function changeGig(button) {
    const action = button.dataset.gigAction;
    if (action === 'withdraw' && !confirm('Are you sure you want to withdraw your application?')) return;

    button.dataset.sending = 'true';
    clearStatusMessages();
    fetch(button.dataset.url, {
        method: 'POST',
        headers: { 'X-CSRFToken': getCookie('csrftoken'), 'Content-Type': 'application/json' }
    })
    .then(res => readJson(res))
    .then(data => {
        if (data.success) {
            showMessage(GIG_ACTION_DONE[action], 'success');
            tellGigChanged('This was saved, but the page could not be updated. Reload it to see the change.');
        } else {
            delete button.dataset.sending;
            showMessage(failureMessage(data), 'error');
            tellGigChanged('');
        }
    })
    .catch(() => {
        delete button.dataset.sending;
        showMessage('Could not reach the site. Reload the page to see whether this was saved.', 'error');
    });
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
