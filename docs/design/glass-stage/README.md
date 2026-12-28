# Glass stage: the approved design

The look of the redesign, approved by the owner on 2026-12-28. It is a clickable prototype with sample data, not production code. Open `prototype.html` in a browser, or look at `preview.png`.

## What to take from it

- **The instrument slide is the filter.** Five instruments stand on a green stage. A glass pane slides along the labels under them, and the gig list, the counts and the heading follow while it moves. It works by dragging, tapping an instrument, swiping, and with the arrow keys, because under the glass it is a group of radio buttons.
- **A thumb on the glass still scrolls the page.** `touch-action: pan-y` on the pane. Only sideways movement moves the glass.
- **Glass in two places only:** the slide and the round menu button. Everything else is flat.
- **Colour lives at the top of a page.** Green wall, near-black floor, amber instruments. Below that: white, plain rows with thin lines, no cards.
- **The menu is one button with three dots, top right.** It opens a panel from the right. It moves out of the way while reading down and returns on the way up.
- **List left, details right** from 960 px. Below that the details open as a sheet from the bottom.
- **Type:** Anybody (condensed) for headings, Figtree for everything else. Both are open source (SIL OFL).

## Where things are

| File | What it holds |
|---|---|
| `src/glass.js` | The glass, in plain WebGL without a library. Meant to be carried over almost as it is |
| `src/stage.js`, `src/art.js` | Colours, instrument order, the drawings |
| `src/style.css` | Sizes, spacing, colours, the narrow-screen rules |
| `src/main.jsx` | Behaviour, in React. The site uses Django templates and plain JavaScript (ADR-001), so read it and rewrite it |
| `test.cjs` | What the prototype was tested for in Chromium |

## Good to know about the glass

- The words on the glass are painted from the live text of the page, so the picture and the real controls always line up. They are drawn larger than needed because the glass magnifies them.
- The scene is one shader pass. It draws only while something moves.
- Letting go throws the glass to the label its speed would reach.
- On a phone one instrument fills the stage and the camera follows the glass.
- Over ordinary page content the menu button bends what is behind it with a displacement map. Only Chromium can do that. Safari and Firefox accept the CSS but bend nothing, so the code asks which browser it is and they get a plain blur.
- All drawings share one scale, about 3 px per cm.

Without WebGL the slide falls back to flat pictures. People who ask for less motion or less transparency get a still, solid version.
