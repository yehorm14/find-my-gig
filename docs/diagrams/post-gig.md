# Post a gig

What happens when a band posts a gig. The page sends one request at a time. It gives up after 30 seconds, and then the person is told to look in My gigs, because the gig may be there.

The form asks for the venue and the city. They are stored as one location, "Venue, City", because the gig list reads the city from the end of it.

Saving waits for Google for up to five seconds, but only when a backend key is set. When Google cannot be reached or refuses, that is logged and the gig is saved without a map position. An `OK` answer without a position is not handled: posting fails with a 500 and nothing is saved.

```mermaid
sequenceDiagram
  participant Band
  participant Page
  participant Posting
  participant Rules
  participant Gig
  participant Google
  Band->>Page: fill in the form and send it
  alt a field is empty
    Page-->>Band: a message next to each empty field
  else all filled in
    Page->>Band: posting, this can take a few seconds
    Page->>Posting: POST as JSON
    Posting->>Rules: check lengths, instrument, date and city
    alt something is wrong
      Posting-->>Page: 400 with the messages of each field
      Page-->>Band: the messages next to the fields, the text stays
    else all fine
      Posting->>Gig: save
      opt a backend key is set
        Gig->>Google: where is this place?
        Google-->>Gig: position, or a refusal
      end
      Posting-->>Page: success
      Page-->>Band: the form is emptied, My gigs opens
    else no clear answer
      Page-->>Band: not confirmed, look in My gigs first
    end
  end
  %% Band = outside
  %% Page = static/find_my_gig/js/post_gig.js
  %% Posting = gigs/views.py#create_gig_listing
  %% Rules = gigs/forms.py#ListingCreateForm
  %% Gig = gigs/models.py#Listing
  %% Google = outside
```
