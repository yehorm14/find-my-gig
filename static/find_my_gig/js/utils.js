/**
 * Retrieves the value of a specific cookie (used primarily for CSRF tokens).
 */
function getCookie(name) {
    let cookieValue = null;
    if (document.cookie && document.cookie !== '') {
        const cookies = document.cookie.split(';');
        cookies.forEach(function (cookie) {
            const trimmed = cookie.trim();
            if (trimmed.startsWith(name + '=')) {
                cookieValue = decodeURIComponent(trimmed.slice(name.length + 1));
            }
        });
    }
    return cookieValue;
}

/**
 * Reads the JSON body of a fetch response whatever its HTTP status: the AJAX
 * endpoints answer failures with 4xx statuses and a JSON body
 * ({success: false, error: ...}). A body that is not JSON (for example an
 * HTML error page) becomes a generic failure payload so callers can keep
 * reading data.success / data.error.
 */
function readJson(response) {
    if (response.status === 401) {
        // Session expired or signed out in another tab: go to login and come back.
        redirectToLogin();
        // Never settles: the page is leaving, so callers must not show an error first.
        return new Promise(function () {});
    }
    return response.json().catch(function () {
        return { success: false, error: 'Something went wrong (' + response.status + ')' };
    });
}

/**
 * Displays a temporary status message on the screen.
 */
function showStatusMessage(elementId, message, type) {
    const messageDiv = document.getElementById(elementId);
    if (messageDiv) {
        messageDiv.textContent = message;
        messageDiv.className = 'status-' + type;
        messageDiv.style.display = 'block';

        setTimeout(function () {
            messageDiv.style.display = 'none';
            messageDiv.textContent = '';
        }, 3000);
    }
}

/**
 * Checks if the body tag indicates an authenticated session.
 */
function isLoggedIn() {
    return document.body.classList.contains('user-logged-in');
}

/**
 * Redirects unauthenticated users to the login page, retaining their current destination.
 */
function redirectToLogin() {
    const currentPage = window.location.pathname + window.location.search;
    window.location.href = '/login/?next=' + encodeURIComponent(currentPage);
}

/**
 * Formats a date string into a standard GB format (e.g., 25 December 2024).
 */
function formatDate(dateString) {
    const date = new Date(dateString);
    const options = { day: 'numeric', month: 'long', year: 'numeric' };
    return date.toLocaleDateString('en-GB', options);
}

// ==========================================================================
// FORCE FRESH DATA ON BACK NAVIGATION (Bust the bfcache)
// ==========================================================================
window.addEventListener('pageshow', function (event) {
    // 'event.persisted' is true if the page was loaded from the browser's cache
    if (event.persisted) {
        // Force the browser to silently reload the page and ask Django for fresh data
        window.location.reload();
    }
});