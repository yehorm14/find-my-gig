# ADR-007: Own layout and stylesheet, next to Bootstrap until every page has moved

- **Status:** proposed
- **Date:** 2026-12-28
- **Advisor review:** pending

## Context
The owner chose a new look on 2026-12-28 (#78). It is built one page at a time, so old and new pages have to work side by side. The prototype uses React, Tailwind and a component library, which ADR-001 rules out.

## Decision
New pages extend `gigs/layout.html` and load one hand-written stylesheet, `site.css`. Old pages keep `gigs/base.html`, Bootstrap and `style.css` untouched until #86 removes them. Fonts are served from our own static files.

The menu is a native `<dialog>`. Its `popover` attribute lets the browser open it without JavaScript. When `menu.js` runs, it removes that attribute and opens the dialog as a modal instead, because a popover does not keep focus inside.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| Second layout and stylesheet (chosen) | Old pages cannot break, each page moves alone | Two looks in `dev` until #86 |
| Change `base.html` in place | One layout | Every page changes at once, and Bootstrap and the new rules fight over names such as `.btn` and `.row` |
| `details` element for the menu without JavaScript | Works in older browsers | Needs a second way to show the same panel |
| Fonts from a CDN | No files in the repository | Another outside service sees every visitor |

## Consequences
A page uses one stylesheet or the other, never both. Without JavaScript the menu needs a browser with popover support: Chrome 114, Safari 17, Firefox 125 or newer. With JavaScript older browsers work too. `main` must not be released before #86.

#86 removed `base.html`, `style.css` and Bootstrap, so `layout.html` and `site.css` are now the only layout and stylesheet.

## Advisor notes
None yet.
