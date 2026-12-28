# ADR-011: The signed-in lists work like the gig list

- **Status:** proposed
- **Date:** 2026-12-28
- **Advisor review:** pending

## Context
The dashboards, applications, bookmarks, My gigs, reach-outs, inbox and reviews move to the new look (#84). The approved prototype does not show them. Several of them delete things, and on My gigs the Accept and Decline buttons of many people stand under each other.

## Decision
Applications, bookmarks and My gigs are the list with details of [ADR-009](ADR-009-the-address-names-the-open-gig.md), at their own address with `gig=<id>`. Applications and bookmarks show the same details as the gigs page. My gigs shows the applicants in that place. The inbox, reach-outs and reviews are short texts, so they are shown whole in one list.

A button asks with the question of the browser when it has `data-question`, as Withdraw did before. The question names what is deleted and what goes with it.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| The question of the browser (chosen) | Already used by Withdraw. Escape, Cancel and the focus work everywhere, and nothing behind it can be pressed | It looks like the browser, not like the site |
| Our own dialog | Looks like the site | On a phone it opens on top of the sheet, and every way to close it has to be built and tested |
| Applicants as their own page | A short list of gigs | Two pages to go back and forth between for every gig |
| Applicants with an open answer on top of the others | The next one to answer is always first | After Accept another person moves under the finger |

## Consequences
- Applicants stay in the order in which they applied. The gigs with someone waiting come first in the list instead.
- Accept and Decline of one applicant count as one change: while one is on its way, neither takes a press. The button of the answer that was given is off but keeps the focus.
- Saved does not ask before it removes a bookmark, on every page. The gig stays open, and Save in the same place brings the bookmark back.
- After Withdraw the gig leaves the list and stays open, so that a person can apply again. After Delete gig the first gig takes its place, or the sheet closes.
- A gig whose sheet was closed while its change was on its way is still the one that a wide window shows.
- The rows of My gigs lead to `?gig=<id>` and not to the page of the gig, because only My gigs has the applicants. Without JavaScript the details stand below the list on a narrow page.
- An account that is neither a musician nor a band gets a page that says so at `/dashboard/`. Before, `/` and `/dashboard/` sent it back and forth.

## Advisor notes
None yet.
