# Progress

## Now

- Works: the whole site on `dev`, live as a [read-only demo](https://find-my-gig.onrender.com). The live site still has the old look until the release.
- The "glass stage" redesign (#78) is built: every page uses `layout.html` and `site.css`. Bootstrap, the old stylesheet and the old scripts and icons are gone.
- Waits for a person:
  - Pull request #72 (Dependabot).
  - Pull request #87 is a design reference from another session. Leave it alone.
  - Issue #19 (licence, needs the team's agreement).
  - The private security items from 2026-12-15, if they are still open.
  - Owner decisions:
    - Where a new account lands after signing up from a gig. Today it is the account's own profile, not the gig.
    - "My reviews" is linked only from the dashboards, not from the menu.
    - Nobody can set their location, although profiles show it.
    - Profile: pictures up to 5 MB, and an emptied age removes the saved age.
    - ADR-006 to ADR-011 are still "proposed".
- Next: one release from `dev` to `main`, then a check of the live Render site.
- Known flaws, small:
  - Go back after a review, or after signing in from a profile, first returns to the same profile.
  - At 320 px with 200% text the heading on the stage of the gigs page is cut off.
  - A band with more than 20 gigs may find a new gig on page 2 of My gigs, and nothing says that it was posted.
  - Without JavaScript, Apply and Save on a gig do nothing and say nothing. Other pages have a "Turn on JavaScript" note.
  - The sheet's close button ignores a press in the first half second after the sheet opens (the guard against a double tap in `modal.js`).
- Not tested anywhere: real phones, real Safari, screen readers, real email, and a real Google Maps key.
- Checks: never run the app, the seed script or browser checks from a worktree inside the repo. `settings.py` calls `load_dotenv()` and may load a parent folder's environment file. Export the commit with `git archive` to a folder outside the repo, with the Google and email variables empty.
- Continue the rules above: `devteam check` must pass before any merge.
- Also found:
  - Making the sample data on Render downloads up to 40 pictures before the server starts. `SEED_SKIP_IMAGES` in `render.yaml` would avoid that. Not known: whether a restart begins with an empty database or with the one from the build.
  - 17 type errors are hidden under `tool.mypy.overrides` in `pyproject.toml`. The two in `gigs/models.py` break on Django 6.0.
  - Unused code: `DEMO_SESSION_KEY` in `gigs/demo.py`.
- Proposed on 2026-12-27 and not yet agreed:
  1. Deleting a gig deletes the reviews of it, so a band can remove its own bad reviews (`Review.listing` in `gigs/models.py`).
  2. A failed or odd answer from Google: it is never looked up again, and an unexpected shape makes posting a gig fail with a 500 (`Listing._geocode` in `gigs/models.py`).
  3. One private security item, told to the owner directly.
- Open product questions: may a band change its answer after the deadline, and may a musician withdraw after being accepted? Both work today.

## Log

### 2026-12-28

- Done later that day, without the autopilot because the owner wanted it quicker: post a gig (#83), dashboards, inbox and profile (#84) and removing the old look (#86) joined on one branch and merged as PR 96, after an independent agent had pressed every button in Chromium, Firefox and WebKit. Every page was measured in Chromium, Firefox and WebKit at 320, 390, 768, 1024 and 1440 px.
- Done: the bands and musicians work (#82, PR 93) is in `dev` at `e6e8bf9`, after the base page and menu, gig filters, gigs page, sign-in pages and gig details. Each had an independent verdict in Chromium, Firefox and WebKit. The branches for post a gig (#83) and for dashboards and profile pages (#84) are built, pushed and pass `devteam check`.

### 2026-12-27

- Done: moved to dev-team 1.0. New map, feature guide, diagrams, type and import checks, and the same checks on GitHub.
- Decided: work lands through pull requests ([ADR-006](docs/decisions/ADR-006-a-program-merges-to-dev.md)). No high-risk paths beyond the standard ones. Render deploys `main` automatically.
- Learned: `docs/architecture.md` had gone stale in about ten places within two weeks. Most of it is now in pages that `devteam check` compares with the code.

### 2026-12-15: Onboarding
- **Done:** documentation created (`CLAUDE.md`, `docs/architecture.md`, `docs/engineering.md`, ADR-001 to ADR-005); diagnosis written and reviewed by the senior advisor; 5 open issues triaged (all kept, #5 narrowed); 7 new issues proposed and ranked in `docs/onboarding/issue-triage.md`.
- **In progress:** none.
- **Blocked:** private security items need owner action.
- **2026-12-16 follow-up:** local baseline run (197 tests pass, Python 3.12); created issues #37 to #43 (A, E, D, G, C, I, J) and opened the onboarding PR.
- **Decisions:** [ADR-001](docs/decisions/ADR-001-django-monolith-server-rendered.md), [ADR-002](docs/decisions/ADR-002-sqlite-on-render-free-plan.md), [ADR-003](docs/decisions/ADR-003-stock-user-with-profile-models.md), [ADR-004](docs/decisions/ADR-004-optional-google-maps-and-offline-tests.md), [ADR-005](docs/decisions/ADR-005-read-only-demo-mode.md)
- **Next session:** merge PR #36, then #5 (demo deploy), #35, then #37 (input validation).
