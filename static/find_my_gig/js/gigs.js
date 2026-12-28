// ==========================================================================
// 1. APPLY, WITHDRAW AND BOOKMARK
// ==========================================================================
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

    // ==========================================================================
    // 2. BAND/VENUE INTERACTION LOGIC (SEND INTEREST)
    // ==========================================================================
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

// ==========================================================================
// 3. GOOGLE MAPS INITIALIZATION (Must be globally accessible)
// ==========================================================================
function initMap() {
    const mapElements = document.querySelectorAll('.gig-mini-map, .gig-map-large');

    mapElements.forEach((mapDiv) => {
        const lat = parseFloat(mapDiv.getAttribute('data-lat'));
        const lng = parseFloat(mapDiv.getAttribute('data-lng'));
        const title = mapDiv.getAttribute('data-title');
        const isShown = mapDiv.parentElement.getClientRects().length > 0;

        if (!isNaN(lat) && !isNaN(lng) && isShown && !mapDiv.dataset.drawn) {
            const location = { lat: lat, lng: lng };
            mapDiv.dataset.drawn = 'true';
            mapDiv.hidden = false;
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

/**
 * Draws maps that came into the page after the Google script. Before that, the script calls initMap itself.
 */
function drawMaps() {
    if (window.google && window.google.maps) initMap();
}
