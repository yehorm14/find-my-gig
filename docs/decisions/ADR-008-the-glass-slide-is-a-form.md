# ADR-008: The glass slide is an ordinary form with a picture on top

- **Status:** proposed
- **Date:** 2026-12-28
- **Advisor review:** pending

## Context
The approved design for the gigs page (#80) filters with a glass pane that slides over seven instruments. It must also work with the keyboard, without JavaScript and without WebGL, and the prototype is written in React, which ADR-001 rules out.

## Decision
The filters are one GET form with radio buttons and checkboxes, answered by the same view and template in every case. `glass.js` draws over the radio buttons and paints their words from the page. `list_page.js` fetches the whole page at the new address and takes the parts marked `data-live` out of the answer. It replaces the address and does not add a history entry.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| Fetch the whole page and take parts (chosen) | One view, one template, one address. A reload, a shared link and no JavaScript give the same page | Each answer carries some markup that is thrown away |
| A JSON endpoint and rows built in the browser | Smaller answers | Rows, counts and headings written twice, in Python and JavaScript |
| A partial template at the same address | Smaller answers | The browser may show the stored partial as the page after going back |
| A history entry for every choice | Back undoes one choice | One drag across the slide adds six entries before the page can be left |
| Instrument pictures only from `art.js` | No second copy of the drawings | No pictures without JavaScript |

## Consequences
The filters return to what the list shows when a request fails. The pictures in `images/instruments` are made from `art.js` with `node gigs/tests/js/drawings.test.js --write`, and a test compares them. Filters always lead to `/gigs/`, also from `/`, because `/` sends signed-in people to their dashboard and would lose the filters of a shared link.

When the browser takes a touch over to scroll the page, the glass returns to where the touch began, so a thumb that wanders sideways first changes nothing.

The bent edge of the glass bends the drawings but not the words. On a phone the edge takes up most of the narrow pane, and bent words lost their first and last letters.

## Advisor notes
None yet.
