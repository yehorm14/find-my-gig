# ADR-001: Single Django app with server-rendered templates and vanilla JS

- **Status:** accepted
- **Date:** 2026-12-15
- **Advisor review:** Approve (2026-12-15)

## Context
Recorded during onboarding. The code is one Django project (`find_my_gig`) with one app (`gigs`). Pages are Django templates styled with Bootstrap 5 from a CDN. Interactive actions (apply, bookmark, create listing, accept or decline, reach-out, profile edit) are JSON POST endpoints in `gigs/views.py`, called from vanilla JavaScript in `static/find_my_gig/js/` with the CSRF token in a header. There is no frontend build step. This was probably chosen because it was a university team project built on the Django curriculum and needed to be simple for several contributors.

## Decision
Keep a single Django app rendering HTML on the server, with small vanilla JS modules for interactive actions. No SPA framework and no JS build step.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| Server-rendered Django + vanilla JS (current) | Simple, one language for logic, no build, easy deploy | `views.py` grows large; HTML and JSON endpoints mixed; JS untested apart from one Node test |
| Django REST API + SPA (React or similar) | Clear API, richer UI | Two codebases, build pipeline, much more work for a small app |
| Django + htmx | Fewer custom JS files, still server-rendered | New dependency and a rewrite of existing JS for little gain now |

## Consequences
Easy to run and deploy. Splitting `gigs/views.py` by area (listings, dashboard, profile, auth) is the natural next step when it grows further. JSON endpoints should share one helper for auth failures and validation errors.

## Advisor notes
Approve. Matches the code and is right for this size; no htmx or SPA.
