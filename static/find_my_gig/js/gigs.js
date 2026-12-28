const GIG_ACTION_DONE = {
    apply: 'Application submitted!',
    withdraw: 'Application withdrawn.',
    save: 'Gig saved!',
    unsave: 'Removed from saved.',
};

document.addEventListener('click', function (event) {
    const button = event.target.closest('[data-gig-action]');
    if (button) changeGig(button);
});

function changeGig(button) {
    const action = button.dataset.gigAction;
    const isWanted = action !== 'withdraw' || confirm('Are you sure you want to withdraw your application?');
    if (isWanted) sendChange(button, GIG_ACTION_DONE[action]);
    else rememberPress(changeKey(button));
}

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
