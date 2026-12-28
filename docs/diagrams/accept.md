# Accept or decline

A band decides on an application to its own gig, in the details of the gig on My gigs. An application to another band's gig looks as if it did not exist. The page says what the server confirmed and then loads itself again, so two tabs agree after each answer: the last answer counts. Presses are dropped until 0.6 seconds after the page has changed, and applicants never change places, so a quick second press does not answer for the next person.

```mermaid
sequenceDiagram
  participant Band
  participant Button
  participant Page
  participant Decide
  participant Applications
  Band->>Button: press Accept or Decline
  Button->>Button: the other answer for this applicant waits too
  Button->>Decide: POST with the CSRF token
  Decide->>Applications: find it among this band's gigs
  alt not found, or withdrawn meanwhile
    Decide-->>Button: 404 not_found
    Button-->>Band: "This is no longer there. It may have been removed."
  else found
    Decide->>Applications: store the new status
    Decide-->>Button: success
    Button-->>Band: "You accepted musician_5."
  end
  Button->>Page: the gig changed
  Page->>Page: load My gigs again and take over the list and the details
  Page-->>Band: the new status, the button of this answer is off
  %% Band = outside
  %% Button = static/find_my_gig/js/changes.js#sendChange
  %% Page = static/find_my_gig/js/list_page.js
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
