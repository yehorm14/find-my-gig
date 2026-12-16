# Issue triage: Find My Gig

_Date: 2026-12-15. Ranked by the senior advisor on 2026-12-15._

## Existing open issues
| # | Title | Verdict (keep / duplicate of # / stale / done) | Note |
|---|---|---|---|
| #35 | Clear stale map coordinates when a gig venue changes | keep | Confirmed: `gigs/models.py:128-131` returns before clearing coordinates when `GOOGLE_MAPS_BACKEND_KEY` is unset. |
| #34 | Give visitors a direct route to browse gigs from the opening screen | keep | Open PR #36 (`codex/find-my-gig-browse-first`, CI green) closes it. Review and merge the PR rather than starting new work. |
| #26 | Protect main and maintain secure CI dependencies | keep | Still valid: `ci.yml:15-16` uses `actions/checkout@v4` and `actions/setup-python@v5` tags and has no `permissions:` block. Branch protection needs owner settings access. |
| #19 | Add a licence | keep | No `LICENSE` file. Blocked on team agreement, not on code. |
| #5 | Create a seeded, no-signup Find My Gig portfolio demo | keep (narrowed) | The code part is done: `DEMO_MODE` and `ReadOnlyDemoMiddleware` exist (`gigs/demo.py`) and its dependencies #2, #3, #4 are closed. Remaining: set `DEMO_MODE=true` in `render.yaml`, stop seeding in the build step (`render.yaml:6`, the build DB is discarded and it downloads images from picsum.photos), deploy, verify cold start and no-Maps path, add the URL to the README. Also apply the deploy note the owner received privately. Advisor additions: keep seeded gig deadlines in the future (seed dates are today plus 1 to 60 days and past gigs are hidden, `population_script.py:255`, `gigs/views.py:63-65`); verify whether Render keeps the build-time DB before moving the seed out of the build, since moving it puts about 40 image downloads on every cold start; record the owner's demo-only versus real-users decision here (was proposed issue K). |

## Ranked backlog (senior advisor, 2026-12-15)
Existing issues and proposed issues in one order. Private security items are tracked outside the repo.

| Rank | Item | Labels | Impact | Effort | Model | Reason |
|---|---|---|---|---|---|---|
| 1 | Private security items (owner) | n/a | high | S | owner + sonnet | Shared privately with the owner. |
| 2 | #5 read-only demo deploy (absorbs demo config, stale deadlines, storage decision) | existing | high | M | sonnet | Only path to a safe public demo. Verify build persistence first. |
| 3 | PR #36 for #34 | existing | medium | S | sonnet (review) | Already green; merge before #5 changes the landing page. |
| 4 | #35 stale coordinates | existing | medium | S | haiku | Confirmed at `gigs/models.py:128-131`. |
| 5 | A. Validate input in the listing, reach-out and signup endpoints (#37) | dev-team, type:bug | medium | S | sonnet | Real input gaps; use forms. |
| 6 | #26 CI and repository hardening | existing | medium | S | haiku | Public repo; branch protection needs the owner. |
| 7 | E. Add ruff linting and a CI lint step (#38) | dev-team, type:tech-debt | medium | S | haiku | Cheap guard; do before G. |
| 8 | D. Return JSON errors to logged-out calls on JSON endpoints (#39) | dev-team, type:bug | low | S | sonnet | Consistency; includes the `next` encoding fix. |
| 9 | G. Remove dead and duplicated code (#40) | dev-team, type:tech-debt | low | S | haiku | After E. Includes the `Review.comment` verbose_name fix. |
| 10 | #19 licence | existing | low | S | haiku | Blocked on team agreement. |
| 11 | C. Make password reset email safe in production (#41) | dev-team, type:bug | low | S | sonnet | Matters only with real users. |
| 12 | I. Add a smoke test for the seed script (#42) | dev-team, type:test | low | S | sonnet | The seed runs on every start; a break blocks startup. |
| 13 | J. Add Subresource Integrity to CDN assets (#43) | dev-team, type:security | low | S | haiku | Low value, cheap. |

**Dropped or merged on advice:**
- B (review comment length): dropped as written. Django never enforces `TextField.max_length`, so the test could not pass; the cosmetic `verbose_name` fix moved into G.
- F (move geocoding out of `save()`): dropped. Speculative for a demo; ADR-004 records it as the future step.
- H (query counts): dropped. Lists are paginated and the cost is unmeasured.
- K (persistent storage): merged into #5 as an owner question.

## Proposed new issues (created 2026-12-16 as #37 to #43)
| Rank | Title | Labels | Impact | Effort | Model | Duplicates checked |
|---|---|---|---|---|---|---|
| 5 | #37 Validate input in the listing, reach-out and signup endpoints | dev-team, type:bug | medium | S | sonnet | yes, none open |
| 7 | #38 Add ruff linting and a CI lint step | dev-team, type:tech-debt | medium | S | haiku | yes; #26 covers CI security, not lint |
| 8 | #39 Return JSON errors to logged-out calls on JSON endpoints | dev-team, type:bug | low | S | sonnet | yes, none open |
| 9 | #40 Remove dead and duplicated code | dev-team, type:tech-debt | low | S | haiku | yes, none open |
| 11 | #41 Make password reset email safe in production | dev-team, type:bug | low | S | sonnet | yes, none open |
| 12 | #42 Add a smoke test for the seed script | dev-team, type:test | low | S | sonnet | yes, none open |
| 13 | #43 Add Subresource Integrity to CDN assets | dev-team, type:security | low | S | haiku | yes; #26 is CI only |

### Issue bodies
Each proposed issue, ready to paste.

#### A. Validate input in the listing, reach-out and signup endpoints (#37)
**What and why**
`create_gig_listing` builds a `Listing` from JSON with `Listing.objects.create()` and never checks lengths, so `title` (max 50), `location` and `req_instruments` (max 100) can be longer than the model allows, and `description` is unbounded. `send_interest` stores an unbounded message. Django never enforces `TextField.max_length`, so `full_clean()` alone is not enough. SQLite stores them anyway; Postgres would raise an unhandled `DataError` (500). Signup accepts an empty or oversized `band_name`. `delete_media` parsing in the profile form uses `str.isdigit()`, which accepts characters like "²" that `int()` rejects.

**Acceptance criteria**
- [ ] Creating a listing with any field over its model `max_length` returns a JSON 400 with a clear error code and creates nothing.
- [ ] Band signup with an empty or over-50-character band name re-renders the form with an error and creates no user.
- [ ] `delete_media` ignores or rejects non-ASCII digit strings without raising.
- [ ] Listing `description` and reach-out `message` are capped (1000 characters, matching the review form) and over-long input returns a JSON 400.
- [ ] Validation uses Django forms, matching `gigs/forms.py`, not `full_clean()`.
- [ ] Regression tests for each case in `gigs/tests/test_views.py` or `test_profile_update.py`.

**Evidence**
`gigs/views.py:443-462`, `gigs/views.py:704-712`, `gigs/views.py:315-316`, `gigs/forms.py:140`, `gigs/models.py:94`. DIAGNOSIS.md M2.

**Suggested model:** sonnet

#### C. Make password reset email safe in production (#41)
**What and why**
When `EMAIL_USER` and `EMAIL_PASS` are unset, settings fall back to the console email backend even with `DEBUG` false. In production, users never get reset emails and reset links are written to server logs. `DEFAULT_FROM_EMAIL` is not set.

**Acceptance criteria**
- [ ] With `DEBUG` false and no SMTP credentials, the app logs a clear warning at startup (or a Django system check warning) and reset emails are not written with their links to stdout; pick one approach and document it in `docs/DEPLOY.md`.
- [ ] `DEFAULT_FROM_EMAIL` comes from an env var with a sensible default, listed in `.env.example` and `docs/DEPLOY.md`.
- [ ] Local development (`DEBUG` true) still prints emails to the console.
- [ ] Tests cover both configurations.

**Evidence**
`find_my_gig/settings.py:43-55`. DIAGNOSIS.md Low findings (Medium if the app gets real users).

**Suggested model:** sonnet

#### D. Return JSON errors to logged-out calls on JSON endpoints (#39)
**What and why**
Several JSON endpoints use `@login_required`, which answers a logged-out `fetch` with a 302 to the HTML login page. The JS then parses HTML as JSON. `listing_action` already returns a JSON 403; the others should match.

**Acceptance criteria**
- [ ] One decorator (for example `json_login_required`) returns `{"success": false, "error": "login_required"}` with status 401 for anonymous requests.
- [ ] Applied to `update_profile`, `delete_account`, `create_gig_listing`, `delete_listing`, `send_interest`, `delete_interest` and accept/decline endpoints.
- [ ] Front-end JS redirects to login on 401 (reusing `utils.js`), with `next` built using `encodeURIComponent` (`utils.js:60`).
- [ ] Tests for an anonymous POST to each endpoint.

**Evidence**
`gigs/views.py:326, 417, 432, 483, 689, 718, 728`; `gigs/views.py:521` (`listing_action`); `static/find_my_gig/js/utils.js:60`.

**Suggested model:** sonnet

#### E. Add ruff linting and a CI lint step (#38)
**What and why**
There is no linter or formatter, so style drifts and simple errors (unused imports, shadowed names) go unnoticed. Several unused imports already exist.

**Acceptance criteria**
- [ ] `ruff` pinned in a new `requirements-dev.txt`; config in `pyproject.toml` with a small rule set (pyflakes, pycodestyle errors, isort), excluding migrations.
- [ ] Existing violations fixed or explicitly ignored in one commit; no behaviour changes.
- [ ] CI runs `ruff check .` before tests.
- [ ] `CLAUDE.md` and `docs/engineering.md` list the lint command.
- [ ] Formatting (`ruff format`) is out of scope unless the owner agrees to a repo-wide reformat.

**Evidence**
No lint config in the repo; `.github/workflows/ci.yml:17-25`. DIAGNOSIS.md M5.

**Suggested model:** haiku

#### G. Remove dead and duplicated code (#40)
**What and why**
Small cleanups found during onboarding that make the code easier to follow. Do after E (ruff) so the linter confirms nothing else is unused.

**Acceptance criteria**
- [ ] Delete `static/find_my_gig/js/review.js` after confirming no template or JS references it.
- [ ] Remove unused `MusicianProfileForm` and `BandProfileForm` (and their import in `views.py`) if nothing uses them.
- [ ] Keep one bfcache reload (either `base.html:11-19` or `utils.js:75-81`).
- [ ] Rename the local `messages` in `my_inbox` (and its template variable) so it no longer shadows `django.contrib.messages`.
- [ ] Change `Review.comment = models.TextField(200)` to drop the accidental `verbose_name` of 200, with its migration.
- [ ] Full test suite passes; no visible behaviour change.

**Evidence**
`static/find_my_gig/js/review.js`, `gigs/forms.py:56-75`, `gigs/views.py:30`, `gigs/views.py:722-723`, `templates/gigs/base.html:11-19`, `gigs/models.py:208`.

**Suggested model:** haiku

#### I. Add a smoke test for the seed script (#42)
**What and why**
`population_script.py` has no test, yet it runs on every Render start, so a break there takes the demo down.

**Acceptance criteria**
- [ ] A smoke test that runs the seed logic with `SEED_SKIP_IMAGES` set on an empty test DB, checks counts, and checks it skips when users exist.
- [ ] All offline; full suite passes.

**Evidence**
`population_script.py`, `render.yaml:6,9`; DIAGNOSIS.md Low findings.

**Suggested model:** sonnet

#### J. Add Subresource Integrity to CDN assets (#43)
**What and why**
Bootstrap and Bootstrap Icons load from jsDelivr with pinned versions but no `integrity` attribute, so a compromised CDN file would run on every page.

**Acceptance criteria**
- [ ] `integrity` and `crossorigin="anonymous"` on every CDN `<link>` and `<script>` tag.
- [ ] Pages still load styles and scripts (manual check plus existing view tests).

**Evidence**
`templates/gigs/base.html:7, 101`, `templates/gigs/musician_review.html:7`.

**Suggested model:** haiku

