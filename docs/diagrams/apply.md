# Apply

What happens between pressing Apply Now and the button changing. The page only reports what the server confirmed. If two requests arrive at once, a database rule lets one through and the other gets "already applied".

```mermaid
sequenceDiagram
  participant Musician
  participant Page
  participant Guard
  participant Apply
  participant Applications
  Musician->>Page: press Apply Now
  Page->>Guard: POST with the CSRF token
  alt session has ended
    Guard-->>Page: 401
    Page-->>Musician: login page, then back here
  else signed in
    Guard->>Apply: the gig
    alt not a musician, own gig, closed, or already applied
      Apply-->>Page: 403 or 400 with a reason
      Page-->>Musician: the reason
    else may apply
      Apply->>Applications: add as Pending
      Apply-->>Page: success
      Page-->>Musician: Withdraw Application
    end
  end
  %% Musician = outside
  %% Page = static/find_my_gig/js/gigs.js
  %% Guard = gigs/views.py#listing_action
  %% Apply = gigs/views.py#apply_gig
  %% Applications = gigs/models.py#Application
```
