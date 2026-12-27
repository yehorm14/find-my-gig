# Post a gig

What happens when a band posts a gig. Saving waits for Google for up to five seconds, but only when a backend key is set. When Google cannot be reached or refuses, that is logged and the gig is saved without a map position. An `OK` answer without a position is not handled: posting fails with a 500 and nothing is saved.

```mermaid
sequenceDiagram
  participant Band
  participant Page
  participant Posting
  participant Rules
  participant Gig
  participant Google
  Band->>Page: fill in the form and send it
  Page->>Posting: POST as JSON
  Posting->>Rules: check lengths and the date format
  alt a field is missing, too long, or the date is past
    Posting-->>Page: 400 with a message
    Page-->>Band: the message
  else all fine
    Posting->>Gig: save
    opt a backend key is set
      Gig->>Google: where is this place?
      Google-->>Gig: position, or a refusal
    end
    Posting-->>Page: success
    Page-->>Band: My Listings
  end
  %% Band = outside
  %% Page = static/find_my_gig/js/dashboard.js
  %% Posting = gigs/views.py#create_gig_listing
  %% Rules = gigs/forms.py#ListingCreateForm
  %% Gig = gigs/models.py#Listing
  %% Google = outside
```
