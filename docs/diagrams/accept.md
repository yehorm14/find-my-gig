# Accept or decline

A band decides on an application to its own gig. An application to another band's gig looks as if it did not exist.

```mermaid
sequenceDiagram
  participant Band
  participant Page
  participant Decide
  participant Applications
  Band->>Page: press Accept or Decline
  Page->>Decide: POST with the CSRF token
  Decide->>Applications: find it among this band's gigs
  alt not found, or withdrawn meanwhile
    Decide-->>Page: 404
    Page-->>Band: not_found
  else found
    Decide->>Applications: store the new status
    Decide-->>Page: success with the status
    Page-->>Band: new badge
  end
  %% Band = outside
  %% Page = static/find_my_gig/js/dashboard.js
  %% Decide = gigs/views.py#_set_application_status
  %% Applications = gigs/models.py#Application
```

## Stages of an application

The band can change its mind at any time, also after the deadline. Withdrawing deletes the application from any stage. Only Accepted allows reviews.

```mermaid
stateDiagram-v2
  [*] --> Pending: musician applies
  Pending --> Accepted: band accepts
  Pending --> Declined: band declines
  Accepted --> Declined: band declines
  Declined --> Accepted: band accepts
  Pending --> [*]: musician withdraws
  Accepted --> [*]: musician withdraws
  Declined --> [*]: musician withdraws
  %% * = gigs/models.py#Application
```
