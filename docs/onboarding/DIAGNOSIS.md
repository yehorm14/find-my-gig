# Diagnosis: Find My Gig

_Date: 2026-12-15. Commit: 7978226. Reviewed by the senior advisor: yes (2026-12-15, approve with changes)._

## Summary
Find My Gig is a small, well-kept Django monolith (about 1,600 lines of app Python, 30 templates, 197 tests) with env-driven config, an offline test suite and green CI. Recent work (#2, #3, #4, #22 to #33) already fixed validation, review rules, the Django 5.2 upgrade and listing polish, so the remaining problems are mostly at the edges: input validation in the JSON endpoints, a few deploy and config gaps, and no lint tooling. The biggest risks are in deployment: the read-only demo is not switched on in the blueprint, seeded gigs expire about 60 days after a deploy, and security findings were shared privately with the owner. The most valuable next step is to resolve the private security items, then ship the read-only demo (#5) with a safe deploy config.

## Scorecard
| Area | Rating (good / ok / weak / missing) | One-line reason |
|---|---|---|
| Runs locally from the README | good | Clear venv, `.env.example`, migrate, seed and runserver steps; demo logins documented. |
| Tests and coverage | good (CI evidence; local run pending) | 197 tests over views, models, reviews, auth, demo, hardening, geocoding; forms, context processors and the seed script only covered indirectly. |
| Code structure | ok | Sensible split into reviews, directory, demo and forms, but `views.py` is 739 lines mixing HTML and JSON endpoints. |
| Error handling | ok | Geocoding failures logged, JSON errors consistent; some JSON endpoints skip length checks and logged-out AJAX calls get an HTML redirect. |
| Security | ok | CSRF, ownership checks, no XSS sinks, strict secret handling; findings shared privately with the owner. |
| Dependencies | good | 13 exact pins, Django 5.2 LTS; no automated vulnerability scan. |
| Documentation | ok | Strong README and DEPLOY.md; no architecture or decision docs before this onboarding. |
| CI / automation | ok | Migration check, collectstatic and tests on every PR; no lint, unpinned action tags, no `permissions:` block (#26). |
| Deployment | weak | Render free plan with SQLite, `DEMO_MODE` not set (demo mode fails open), seeded gigs expire, no live URL. |

## Baseline
- Install: pending owner OK for a local run (see Open questions). CI installs `requirements.txt` cleanly on Python 3.12.
- Tests: `DJANGO_SECRET_KEY=dev-team-test-only python manage.py test`: local run pending. CI on `main` (2026-11-28, commit for #33) passed; PR #36 (2026-12-12) reports 201 tests passing.
- Migrations: CI runs `makemigrations --check --dry-run` and passes.
- Lint: no linter or formatter configured.

## Findings
Ordered by severity. Each has evidence (file:line or command output).

### High
- **H1. Security findings shared privately with the owner.** Not described here because the repo is public.

### Medium
- **M1. Stale map coordinates when a venue changes without a backend key.** `gigs/models.py:128-131` returns before clearing `latitude` and `longitude`. Already tracked as #35.
- **M2. JSON endpoints do not enforce field lengths.** `create_gig_listing` passes `title`, `location`, `req_instruments` and `description` straight to `Listing.objects.create` (`gigs/views.py:443-462`) without a form, so `max_length` (for example `Listing.title`, `gigs/models.py:94`) is not enforced on SQLite and would raise an unhandled `DataError` on Postgres. `send_interest` stores an unbounded message (`gigs/views.py:704-712`). Signup accepts an empty or oversized `band_name` (`gigs/views.py:315-316`). `TextField` limits are never enforced by Django at model or DB level, so these need forms, not `full_clean()`.
- **M3. Seeded gigs expire and the demo empties.** Seed deadlines are seed date plus 1 to 60 days (`population_script.py:255`) and `gig_listings` hides past deadlines (`gigs/views.py:63-65`). The start seed skips when users exist (`population_script.py:173`), so a long-running or build-snapshot database shows no gigs about 60 days after the last seed.
- **M4. Demo mode fails open and the deploy config is incomplete.** `DEMO_MODE` defaults to off and `render.yaml` does not set it, so the public service is writable unless someone remembers the dashboard variable (ADR-005). The build step (`render.yaml:6`) also seeds and downloads about 40 images from picsum.photos. Whether Render keeps the build-time database for the running instance is unverified; check on the live service before moving the seed. Overlaps #5.
- **M5. No lint or format tooling.** No ruff, flake8, black or pre-commit config; CI (`.github/workflows/ci.yml:17-25`) has no lint step.
- **M6. CI and repository hardening.** Mutable action tags (`ci.yml:15-16`), no `permissions:` block, main unprotected. Already tracked as #26.
- **M7 (conditional). Production data storage.** SQLite (`find_my_gig/settings.py:154-159`) and media on Render's free-plan disk are not durable across deploys. Accepted for a demo (ADR-002); becomes High if the app should keep real user data. See Open questions.

### Low
- Password reset falls back to the console email backend even with `DEBUG` false (`find_my_gig/settings.py:51-55`), and `DEFAULT_FROM_EMAIL` is unset. Low for a demo (reset POSTs are blocked in demo mode); Medium with real users.
- `Listing.save()` makes a blocking geocoding call (5 s timeout, `gigs/models.py:107-150`); gunicorn runs with default workers (`render.yaml:9`), so one slow call stalls the site. Only happens when a backend key is set.
- `Review.comment = models.TextField(200)` (`gigs/models.py:208`) passes 200 as `verbose_name`; cosmetic, since the form limits length (`gigs/reviews.py:24`).
- Logged-out AJAX calls to `@login_required` JSON endpoints get a 302 to the HTML login page instead of a JSON 401 or 403 (`gigs/views.py:326, 417, 432, 483, 689, 718, 728`), unlike `listing_action`; `utils.js:60` builds `?next=` without `encodeURIComponent`.
- `delete_media` parsing uses `str.isdigit()` (`gigs/forms.py:140`), which accepts characters such as "²" that `int()` rejects.
- Dead or duplicated code: `static/find_my_gig/js/review.js` is not referenced by any template; `MusicianProfileForm` and `BandProfileForm` are imported but unused (`gigs/forms.py:56-75`, `gigs/views.py:30`); the bfcache reload exists twice (`templates/gigs/base.html:11-19`, `utils.js:75-81`); `my_inbox` shadows the `messages` import (`gigs/views.py:722-723`).
- Possible extra queries (`community_badge` COUNT per call, `gigs/models.py:29-32`; context processors repeat profile lookups). Lists are paginated, so not worth work until measured.
- CDN assets have no Subresource Integrity hashes (`templates/gigs/base.html:7, 101`, `musician_review.html:7`).
- `TESTING = 'test' in sys.argv` (`settings.py:73`) switches off HTTPS hardening; fragile if tests run through another wrapper.
- `withdraw_gig` deletes accepted applications too (`gigs/views.py:594-597`); `BandInterest` has an app-level duplicate guard (`gigs/views.py:709-710`) but no DB constraint. Product decisions, see Open questions.
- Signup does not require a unique email (`gigs/forms.py:36`), so password reset can email several accounts.
- Schema smells: `Musician.media_link` duplicates `MediaLink` (`gigs/models.py:61`); no index on `Listing.deadline`. A user holding both profiles is only theoretical, since signup is the only creation path (ADR-003).
- Migration 0016 raises on rows that break the review constraints and `migrate` runs on every start (`render.yaml:9`); a crash loop only on a persistent DB with bad rows.
- `population_script.py` has no test, and it runs on every Render start; no automated dependency audit.

## Strengths
- Configuration is strict and env-driven: no secret fallback, `DEBUG` off by default, HTTPS hardening when not debugging.
- The custom offline test runner guarantees tests never call real APIs.
- Integrity rules live in DB constraints as well as forms (reviews, applications), with careful data migrations.
- Ownership checks on every state-changing endpoint; no `csrf_exempt`; JS writes user text with `textContent`.
- Clear README, DEPLOY.md, deterministic seed data and a ready read-only demo mode.
- Small, focused recent PRs with green CI.

## Recommended roadmap
1. Owner resolves the private security items (key rotation check, history check, safe demo accounts).
2. Merge PR #36 (#34), then ship the read-only demo (#5): `DEMO_MODE=true` in the blueprint, keep seeded gigs in the future (M3), verify build-time DB persistence on the live service, add the URL to the README.
3. Fix #35 and the endpoint input validation (M2).
4. Repository and CI hardening (#26), then ruff and a CI lint step.
5. Small cleanups (JSON 401s, dead code, seed smoke test).
6. If the app should ever hold real user data, write an ADR for Postgres and object storage to supersede ADR-002, and raise email and storage findings to High.

## Open questions for the owner
- Is the deployed app only a portfolio demo, or should it ever keep real user data? This decides H2 and ADR-002.
- Is a Render service live today, and is `DEMO_MODE` set there?
- OK to run `pip install` and the test suite locally for a baseline?
- Licence (#19): has the team agreed on MIT?
- Product rules: may a musician withdraw an accepted application? Should bands be limited in how often they message the same musician?
