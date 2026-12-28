# Progress

## Now

- Works: the whole site on `dev`, live as a [read-only demo](https://find-my-gig.onrender.com). The live site still has the old look. 236 tests passed on 2026-12-27. To confirm on `dev`, since the redesign merges may change the count.
- Being built: the "glass stage" redesign, tracking issue #78. One release to `main`, only after #86 is in `dev`. Nothing of the redesign is live yet.
  - Merged into `dev`, each with an independent verdict in Chromium, Firefox and WebKit: base page and menu #79 (PR 88), gig filters (PR 89), gigs page #80 (PR 90), sign-in, sign-up and password pages #85 (PR 91), gig details, apply and bookmark #81 (PR 92), bands and musicians #82 (PR 93, at `e6e8bf9`).
  - Built and pushed, `devteam check` passes, not yet independently checked or merged:
    - `task/83-post-a-gig-in-the-new-look` at `6131a36` (contains #82).
    - `task/84-dashboards-lists-and-inbox-in-the-new-look` at `a799ded` (contains #83). Its `PROGRESS.md` will conflict with `dev`.
    - `task/84-profile-pages-in-the-new-look` at `b4d0d01` (contains #83, not the dashboards branch).
  - #86 (remove the old look and finish the redesign) is not started.
- Waits for a person:
  - Pull request #72 (Dependabot).
  - Pull request #87 is a design reference from another session. Leave it alone.
  - Issue #19 (licence, needs the team's agreement).
  - The private security items from 2026-12-15, if they are still open.
  - Owner decisions:
    - Where a new account lands after signing up from a gig. Today it is the account's own profile, not the gig.
    - "My reviews" is linked only from the dashboards, not from the menu.
    - Nobody can set their location, although profiles show it.
    - On the profile branch: pictures up to 5 MB, and an emptied age removes the saved age.
    - ADR-006 to ADR-010 are still "proposed". ADR-011 comes with the dashboards branch.
- Next, in order:
  1. Merge `dev` into the post-a-gig branch, run `devteam check`, a new verifier, then the integrator.
  2. The same for the dashboards branch, then the profile branch. `PROGRESS.md` conflicts in the dashboards branch. When the profile branch is joined with the dashboards work, `dashboard.js` has nothing left, so delete it with its `docs/map.md` row and script tags. Delete account uses `data-next` instead of `data-done`, so it keeps its own few lines. Conflicts are expected in `_reviews.html` (keep both changes), `honest_messages.test.js`, `test_dashboard_js.py`, `site.css`, `docs/map.md` and `docs/features.md`.
  3. #86: remove Bootstrap, the old stylesheet, and unused scripts, markup and images. Update the docs and screenshots. Go through every page as visitor, musician and band at 320, 390, 768, 1024 and 1440 px, in three browsers, with the keyboard alone and against WCAG AA. An independent frontend agent checks every button and interaction. Then a release review, one release to `main`, and a check of the live Render site.
  - Known flaws for #86:
    - A quick double press on the sheet's close button also presses what is behind it (`modal.js`).
    - The sheet's close button scrolls away in a very long gig.
    - Option+Tab after a mouse press in the sheet shows no focus ring (`keepTabInside` in `modal.js`).
    - Go back after a review, or after signing in from a profile, first returns to the same profile.
    - The focus ring of a row covers the first letters.
    - Lists are 5 px too wide at 320 px with 200% text. Fixed on the dashboards branch for `/gigs/` and the pagination. To measure again for bands and musicians.
    - No test for the "Turn on JavaScript to reach out." note.
    - Unused: `.form-shake`, old icons, "My Listings" in `base.html`, and the old `docs/images/home.png`.
- Not tested anywhere: real phones, real Safari, screen readers, real email, and a real Google Maps key.
- Checks: never run the app, the seed script or browser checks from a worktree inside the repo. `settings.py` calls `load_dotenv()` and may load a parent folder's environment file. Export the commit with `git archive` to a folder outside the repo, with the Google and email variables empty.
- Continue the rules above: `devteam check` must pass before any merge.
- Also found:
  - Making the sample data on Render downloads up to 40 pictures before the server starts. `SEED_SKIP_IMAGES` in `render.yaml` would avoid that. Not known: whether a restart begins with an empty database or with the one from the build.
  - 17 type errors are hidden under `tool.mypy.overrides` in `pyproject.toml`. The two in `gigs/models.py` break on Django 6.0.
  - Some failures on the dashboard pages show a raw code such as `not_found`, or nothing (applications, applicants, inbox and saved gigs in `dashboard.js`). `failureMessage` in `utils.js` has the sentences. To confirm after the dashboards branch, which removes `dashboard.js`.
  - Unused code: `DEMO_SESSION_KEY` in `gigs/demo.py`.
- Proposed on 2026-12-27 and not yet agreed:
  1. Deleting a gig deletes the reviews of it, so a band can remove its own bad reviews (`Review.listing` in `gigs/models.py`).
  2. A failed or odd answer from Google: it is never looked up again, and an unexpected shape makes posting a gig fail with a 500 (`Listing._geocode` in `gigs/models.py`).
  3. One private security item, told to the owner directly.
- Open product questions: may a band change its answer after the deadline, and may a musician withdraw after being accepted? Both work today.

## Log

### 2026-12-28

- Done: the bands and musicians work (#82, PR 93) is in `dev` at `e6e8bf9`, after the base page and menu, gig filters, gigs page, sign-in pages and gig details. Each had an independent verdict in Chromium, Firefox and WebKit. The branches for post a gig (#83) and for dashboards and profile pages (#84) are built, pushed and pass `devteam check`.
- Waits: none of the three branches is independently checked or merged yet. The dashboards and profile branches also need a joint merge on `PROGRESS.md` and shared files. Reason: the verifier and integrator steps have not run for them yet. Owner decisions are listed under Now.
- Next: step 1 under Now.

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
