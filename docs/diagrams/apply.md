# Apply

What happens between pressing Apply and the button changing. The page only reports what the server confirmed, and then loads itself again, so that the button, the row, the number of applicants and the Yours filter agree. If two requests arrive at once, a database rule lets one through and the other gets "already applied". Withdraw, Save and Saved work the same way, also on Applications and Bookmarks. Withdraw asks first and names the gig. The new button stands where the old one was, so a quick second press is dropped until 0.6 seconds after the page has changed. For a visitor Apply is a link to sign in, which leads back to the page of the gig.

```mermaid
sequenceDiagram
  participant Musician
  participant Button
  participant Page
  participant Guard
  participant Apply
  participant Applications
  Musician->>Button: press Apply
  Button->>Guard: POST with the CSRF token
  alt session has ended
    Guard-->>Button: 401
    Button-->>Musician: login page, then back here
  else signed in
    Guard->>Apply: the gig
    alt not a musician, own gig, closed, or already applied
      Apply-->>Button: 403 or 400 with a code
      Button-->>Musician: the sentence for that code
    else may apply
      Apply->>Applications: add as Pending
      Apply-->>Button: success
      Button-->>Musician: "Application submitted!"
    end
    Button->>Page: the gig changed
    Page->>Page: load this address again and take over the new parts
    Page->>Button: the page is up to date, take presses again in 0.6 seconds
    Page-->>Musician: Withdraw application
  end
  %% Musician = outside
  %% Button = static/find_my_gig/js/changes.js#sendChange
  %% Page = static/find_my_gig/js/live_parts.js#takeLiveParts
  %% Guard = gigs/views.py#listing_action
  %% Apply = gigs/views.py#apply_gig
  %% Applications = gigs/models.py#Application
```
