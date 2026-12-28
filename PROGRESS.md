# Progress

## Now

- Works: the whole site, live as a [read-only demo](https://find-my-gig.onrender.com). 236 tests pass (2026-12-27).
- Being built: nothing.
- Waits for a person: pull request #72 (Dependabot), issue #19 (licence, needs the team's agreement), and the private security items from 2026-12-15 if they are still open.
- Next, proposed on 2026-12-27 and not yet agreed:
  1. Deleting a gig deletes the reviews of it, so a band can remove its own bad reviews (`Review.listing` in `gigs/models.py`).
  2. A failed or odd answer from Google: it is never looked up again, and an unexpected shape makes posting a gig fail with a 500 (`Listing._geocode` in `gigs/models.py`).
  3. One private security item, told to the owner directly.
- Also found:
  - Making the sample data on Render downloads up to 40 pictures before the server starts. `SEED_SKIP_IMAGES` in `render.yaml` would avoid that. Not known: whether a restart begins with an empty database or with the one from the build.
  - 17 type errors are hidden under `tool.mypy.overrides` in `pyproject.toml`. The two in `gigs/models.py` break on Django 6.0.
  - Some failures on the dashboard pages show a raw code such as `not_found`, or nothing (applications, applicants, inbox and saved gigs in `dashboard.js`). `failureMessage` in `utils.js` has the sentences.
  - Unused code: `formatDate` in `utils.js`, `DEMO_SESSION_KEY` in `gigs/demo.py`.
- Open product questions: may a band change its answer after the deadline, and may a musician withdraw after being accepted? Both work today.

## Log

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
