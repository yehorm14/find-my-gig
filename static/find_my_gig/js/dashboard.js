document.addEventListener('DOMContentLoaded', function () {

    // ==========================================================================
    // --- 4. GIG & APPLICATION MANAGEMENT ---
    // ==========================================================================

    // Withdraw Application
    document.querySelectorAll('.withdraw-application-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
            const gigId = this.dataset.gigId;
            const applicationCard = this.closest('.listing-card');
            const confirmed = confirm('Are you sure you want to withdraw this application?');

            if (confirmed) {
                fetch(`/gigs/${gigId}/withdraw/`, {
                    method: 'POST',
                    headers: {
                        'X-CSRFToken': getCookie('csrftoken'),
                        'Content-Type': 'application/json'
                    }
                })
                .then(response => readJson(response))
                .then(data => {
                    if (data.success) {
                        applicationCard.remove();
                        showStatusMessage('status-message', 'Application withdrawn', 'success');
                    } else {
                        showStatusMessage('status-message', data.message || data.error || 'Could not withdraw application', 'error');
                    }
                })
                .catch(() => showStatusMessage('status-message', 'Could not reach the site. Your application has not been confirmed as withdrawn. Reload the page to check.', 'error'));
            }
        });
    });

    // Accept / Decline an application (band)
    const APPLICATION_STATUS_LABELS = { accept: 'Accepted', decline: 'Declined' };
    ['accept', 'decline'].forEach(function (action) {
        document.querySelectorAll(`.${action}-application-btn`).forEach(function (btn) {
            btn.addEventListener('click', function () {
                const row = this.closest('.applicant-row');
                fetch(`/dashboard/my-listings/applications/${this.dataset.applicationId}/${action}/`, {
                    method: 'POST',
                    headers: {
                        'X-CSRFToken': getCookie('csrftoken'),
                        'Content-Type': 'application/json'
                    }
                })
                .then(response => readJson(response))
                .then(data => {
                    if (data.success) {
                        const label = APPLICATION_STATUS_LABELS[action];
                        const badge = row.querySelector('.application-status');
                        badge.textContent = label;
                        badge.className = `badge application-status status-${label.toLowerCase()} rounded-pill ms-2`;
                        row.querySelector('.accept-application-btn').disabled = (action === 'accept');
                        row.querySelector('.decline-application-btn').disabled = (action === 'decline');
                        showStatusMessage('status-message', `Application ${label.toLowerCase()}`, 'success');
                    } else {
                        showStatusMessage('status-message', data.message || data.error || 'Something went wrong', 'error');
                    }
                })
                .catch(() => showStatusMessage('status-message', 'Network error.', 'error'));
            });
        });
    });

    // Delete Own Listing
    const myListingsList = document.getElementById('my-listings-list');
    if (myListingsList) {
        myListingsList.addEventListener('click', function (e) {
            if (e.target.classList.contains('delete-listing-btn')) {
                const listingId = e.target.dataset.listingId;
                const listingCard = e.target.closest('.listing-card');
                const confirmed = confirm('Are you sure you want to delete this listing?');

                if (confirmed) {
                    fetch(`/dashboard/my-listings/${listingId}/delete/`, {
                        method: 'POST',
                        headers: {
                            'X-CSRFToken': getCookie('csrftoken'),
                            'Content-Type': 'application/json'
                        }
                    })
                    .then(response => readJson(response))
                    .then(data => {
                        if (data.success) {
                            listingCard.remove();
                            showStatusMessage('status-message', 'Listing deleted', 'success');
                        } else {
                            showStatusMessage('status-message', data.message || 'Could not delete the listing', 'error');
                        }
                    })
                    .catch(() => showStatusMessage('status-message', 'Could not reach the site. The listing has not been confirmed as deleted. Reload the page to check.', 'error'));
                }
            }
        });
    }

    // Remove Saved Gig
    document.addEventListener('click', function(e) {
        if (e.target.classList.contains('remove-saved-gig-btn')) {
            e.preventDefault();
            const btn = e.target;
            const gigId = btn.dataset.gigId;
            const savedGigCard = btn.closest('.col-md-6');

            fetch(`/gigs/${gigId}/unsave/`, {
                method: 'POST',
                headers: {
                    'X-CSRFToken': getCookie('csrftoken'),
                    'Content-Type': 'application/json'
                }
            })
            .then(response => readJson(response))
            .then(data => {
                if (data.success) {
                    savedGigCard?.remove();
                    showStatusMessage('status-message', 'Gig removed from saved', 'success');
                } else {
                    showStatusMessage('status-message', 'Failed to remove bookmark', 'error');
                }
            })
            .catch(() => showStatusMessage('status-message', 'Failed to remove bookmark', 'error'));
        }
    });

    // ==========================================================================
    // --- 5. INBOX MANAGEMENT ---
    // ==========================================================================

    // Dismiss Inbox Message
    const inboxList = document.getElementById('inbox-list');
    if (inboxList) {
        inboxList.addEventListener('click', function(e) {
            if (e.target.classList.contains('delete-msg-btn')) {
                const msgId = e.target.dataset.msgId;
                const msgCard = document.getElementById(`msg-${msgId}`);

                fetch(`/dashboard/inbox/${msgId}/delete/`, {
                    method: 'POST',
                    headers: { 
                        'X-CSRFToken': getCookie('csrftoken'), 
                        'Content-Type': 'application/json' 
                    }
                })
                .then(res => readJson(res))
                .then(data => {
                    if (data.success) {
                        msgCard.remove();
                        showStatusMessage('status-message', 'Message dismissed.', 'success');
                    }
                })
                .catch(() => showStatusMessage('status-message', 'Failed to dismiss', 'error'));
            }
        });
    }
});
