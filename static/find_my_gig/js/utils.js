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

const statusTimers = {};

/**
 * Displays a status message on the screen. An error stays until clearStatusMessages or the next message,
 * anything else goes after a while. A new message gets its full time.
 */
function showStatusMessage(elementId, message, type) {
    const messageDiv = document.getElementById(elementId);
    if (messageDiv) {
        messageDiv.textContent = message;
        messageDiv.className = 'status-' + type;
        messageDiv.style.display = 'block';

        clearTimeout(statusTimers[elementId]);
        statusTimers[elementId] = type === 'error' ? null : setTimeout(function () {
            hideStatusMessage(elementId);
        }, 3000);
    }
}

function hideStatusMessage(elementId) {
    const messageDiv = document.getElementById(elementId);
    clearTimeout(statusTimers[elementId]);
    messageDiv.style.display = 'none';
    messageDiv.textContent = '';
}

/**
 * Takes away every status message. Call it when a person starts something new.
 */
function clearStatusMessages() {
    Object.keys(statusTimers).forEach(hideStatusMessage);
}

/**
 * Shows a status message where it can be seen and heard: in the open dialog if it has a message area,
 * otherwise in the page. What is behind an open dialog is hidden from screen readers.
 */
function showMessage(message, type) {
    const area = document.querySelector('dialog[open] .messages > [id]');
    showStatusMessage(area ? area.id : 'status-message', message, type);
}

const FAILURE_SENTENCES = {
    already_applied: 'You have already applied for this gig.',
    deadline_passed: 'Applications for this gig have closed.',
    demo_read_only: 'This is a read-only demo: changes are not saved.',
    message_too_long: 'Your message is too long.',
    not_a_band: 'Only bands can do this.',
    not_a_musician: 'Only musicians can apply for gigs.',
    not_found: 'This is no longer there. It may have been removed.',
    own_gig: 'You cannot apply for your own gig.',
};

/**
 * The sentence for a failure answer {success: false, error: code, message: text}. A text from the server
 * comes first. A few answers carry a sentence as their code. An unknown code is never shown.
 */
function failureMessage(answer) {
    if (answer.message) return answer.message;
    if (Object.hasOwn(FAILURE_SENTENCES, answer.error)) return FAILURE_SENTENCES[answer.error];
    return /\s.*\.$/.test(answer.error) ? answer.error : 'Something went wrong. Please try again.';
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
