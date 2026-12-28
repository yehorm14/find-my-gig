# Filter the gig list

What happens between a choice on the slide or in the filters and the new list. The server decides which gigs are shown and counts them, so the page never counts. An open gig stays open if the new list still has it. Otherwise the page asks once more without it, and the first gig is shown. Without JavaScript the same form is sent with the Show gigs button and the browser loads the whole page.

```mermaid
sequenceDiagram
  participant Person
  participant Slide
  participant Page
  participant List
  participant Filters
  Person->>Slide: drag, tap, swipe or arrow key
  Slide->>Page: the radio button changed
  Page->>Page: drop the request that is still on its way
  Page->>List: GET the address with all filters and the open gig
  List->>Filters: gigs, heading and the count for each instrument
  Filters-->>List: rows and numbers
  alt a newer choice was made
    Page->>Page: ignore this answer
  else answered
    List-->>Page: the whole page
    Page->>Page: take over list, heading, counts, gig, Sign in link and address
    Page-->>Person: "6 gigs need a drummer"
  else failed
    Page->>Slide: back to the filters of the list that is shown
    Page-->>Person: "Could not load the gigs. Please try again."
  end
  %% Person = outside
  %% Slide = static/find_my_gig/js/slide.js
  %% Page = static/find_my_gig/js/list_page.js
  %% List = gigs/views.py#gig_listings
  %% Filters = gigs/gig_filters.py
```
