# Open a gig from the list

What happens between pressing a row and seeing the gig. The page asks for the list address with the gig added and takes the list and the details from one answer. The reasons are in [ADR-009](../decisions/ADR-009-the-address-names-the-open-gig.md). Without JavaScript, and in a new tab, the row opens the full page of the gig. A band and a musician open the same way, with `band=` or `musician=` in the address, `gigs/directory.py` as the list and no map. Applications, bookmarks and My gigs are such lists too, each at its own address.

```mermaid
sequenceDiagram
  participant Person
  participant Page
  participant Panel
  participant List
  participant Map
  participant Google
  Person->>Page: press a row
  Page->>Page: mark the row, drop the request that is still on its way
  opt narrower than 960 px
    Page->>Panel: open the sheet and add a history entry
  end
  Page->>List: GET the list address with gig=7
  opt no answer after 0.4 seconds
    Panel-->>Person: "Loading the gig"
  end
  alt answered
    List-->>Page: the whole page
    Page->>Panel: take over the details, beside the list or in the sheet
    Page->>Page: name the gig in the address and in the Sign in link of the menu
  else the gig was removed
    List-->>Page: the page with the first gig
    Page-->>Person: "This gig is no longer there.", focus on a heading and not on a button of the first gig
  else failed
    Page->>Panel: close the sheet, back to the gig shown before
    Page-->>Person: "Could not load this gig. Please try again."
  end
  opt press Show map, offered with a key and coordinates
    Person->>Map: ask for the map of this gig
    opt not loaded yet
      Map->>Google: GET the map script
    end
    Map-->>Person: the map in place of the button, or "Could not load the map. Please try again."
  end
  opt back button, Escape, close button or a press beside the sheet
    Panel->>Page: closed, go back to the entry of the list
    Page->>Page: forget the choice, so a change of width does not open the sheet again
    Page->>Page: if a change to this gig is still on its way, load the same gig for a wide window
    Page-->>Person: same filters, same place, focus on the row
  end
  %% Person = outside
  %% Page = static/find_my_gig/js/list_page.js
  %% Panel = static/find_my_gig/js/details_panel.js#createDetailsPanel
  %% List = gigs/views.py#gig_listings
  %% Map = static/find_my_gig/js/gigs.js#showMap
  %% Google = outside
```
