# ADR-009: The list address names the open gig

- **Status:** proposed
- **Date:** 2026-12-28
- **Advisor review:** pending

## Context
On the gigs page (#81) a gig opens beside the list from 960 px wide and in a sheet from the bottom below that. A reload, a shared link and the back button have to make sense at both widths, and the filters of [ADR-008](ADR-008-the-glass-slide-is-a-form.md) have to survive.

## Decision
While a gig is open the address is the list address with `gig=<id>` added, such as `/gigs/?instrument=Bass&gig=7`. The server answers it with the list and the details of that gig, so one request brings both, and the browser takes the parts marked `data-live` as in ADR-008. `/gigs/<id>/` is the full page. The rows link to it, and it works without JavaScript.

Beside the list the address is replaced. For the sheet an entry is added, so the back button closes it. Closing the sheet in another way goes back too, so no entry is left over.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| `gig` in the list address (chosen) | A reload or shared link keeps filters and gig. List, details, counts and buttons come from one answer and always agree | Opening a gig loads the list markup again |
| Show `/gigs/<id>/` while the gig is open | Short address | A reload loses the list and its filters |
| Do not change the address | Simple | A reload closes the gig, and there is nothing to share |
| Fetch `/gigs/<id>/` for the details only | Smaller answer | Two requests after applying, which can disagree or fail alone |
| A history entry for every gig beside the list | Back shows the gig before | Reading ten gigs takes ten presses to leave the page |

## Consequences
- A gig named in the address is shown even when the filters leave it out or it has closed. When a person changes a filter and the list loses the open gig, the first gig takes its place. When the list loses it because of a change to the gig, such as withdrawing under Yours, the details stay.
- After a change the page is loaded again instead of being patched in the browser. If that fails, the message says that the change was saved but the page is old.
- When the window becomes narrower than 960 px, a gig that was chosen moves to the sheet. A gig that is shown only because it is the first one does not. A gig whose sheet the person closed does not either: closing ends the choice, so the wide window still shows that gig but the address does not name it, until a row is chosen again.
- Google counts every map that is drawn, and here a gig is opened with one press. So the panel and the sheet load Google's script and draw a map only when a person presses Show map. A map that is shown stays through a change to the gig and is not drawn again. Another gig has its own button. The full page draws its map by itself, as before.
- A visitor who presses Apply is sent to sign in and then to `/gigs/<id>/`, a plain link that works without JavaScript. The filters are not kept on that way.
- The bands and musicians (#82) work the same way with `band=<id>` and `musician=<id>`, from the same scripts.

## Advisor notes
None yet.
