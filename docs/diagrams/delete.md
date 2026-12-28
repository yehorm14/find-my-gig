# Delete a gig or a message

What happens when a band deletes a gig on My gigs. The question names the gig and counts the applications and reviews that go with it. Deleting a message in the inbox works the same way through `delete_interest`, without a sheet: the page of messages is loaded again and the focus goes to its heading.

```mermaid
sequenceDiagram
  participant Band
  participant Button
  participant Delete
  participant Gigs
  participant Page
  Band->>Button: press Delete gig
  Button-->>Band: the question, with the name of the gig and what goes with it
  alt Cancel or Escape
    Button-->>Band: nothing changes, focus on the button
  else yes
    Button->>Delete: POST with the CSRF token
    alt not a gig of this band, or gone
      Delete-->>Button: 404
      Button-->>Band: "This is no longer there. It may have been removed."
      Button->>Page: load the list again
    else its own gig
      Delete->>Gigs: delete it with its applications, reviews and bookmarks
      Delete-->>Button: success
      Button->>Page: the gig is removed
      Page->>Page: load the list again without it, close the sheet
      Page-->>Band: "Gig deleted.", focus on a heading and never on a button of the next gig
    end
  end
  %% Band = outside
  %% Button = static/find_my_gig/js/changes.js#askAndSend
  %% Delete = gigs/views.py#delete_listing
  %% Gigs = gigs/models.py#Listing
  %% Page = static/find_my_gig/js/list_page.js
```
