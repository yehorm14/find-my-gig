# Architecture

_Last updated: 2026-12-15_

## Overview
Find My Gig is a two-sided marketplace: bands post gig listings, musicians browse, apply, bookmark and review them, and bands browse a musician directory and send reach-out messages. It is a single Django project (`find_my_gig`) with one app (`gigs`) that renders server-side templates; a few JSON endpoints are called from vanilla JavaScript with `fetch`. Data lives in SQLite. Google Maps (geocoding on save, a map on each gig) is optional. It deploys to Render's free plan as a read-only demo for portfolio visitors. A setup for a writable site is prepared but not in use (ADR-006, proposed).

```mermaid
flowchart LR
  Browser["Browser<br/>Django templates + Bootstrap 5<br/>vanilla JS (fetch, CSRF header)"]
  subgraph Django["Django 5.2 (gunicorn + WhiteNoise)"]
    MW["Middleware<br/>CSRF, auth, ReadOnlyDemoMiddleware"]
    Views["gigs/views.py<br/>directory.py, demo.py"]
    Logic["forms.py, reviews.py<br/>pagination.py, context_processors.py"]
    Models["gigs/models.py<br/>Listing.save() geocodes"]
  end
  DB[("SQLite db.sqlite3")]
  Media[("media/ uploads<br/>local disk")]
  Geo["Google Geocoding API<br/>(optional)"]
  MapsJS["Google Maps JS<br/>(optional, browser)"]
  SMTP["Gmail SMTP<br/>(optional, password reset)"]

  Browser -->|HTML GET / form POST / JSON POST| MW --> Views --> Logic --> Models --> DB
  Views --> Media
  Models -->|requests.get, 5s timeout| Geo
  Browser --> MapsJS
  Views -->|password reset| SMTP
```

## Tech stack
| Layer | Technology | Version | Notes |
|---|---|---|---|
| Language | Python | 3.12 (CI), 3.12.8 (Render) | |
| Web framework | Django | 5.2.19 (LTS) | stock `django.contrib.auth` User |
| App server | gunicorn | 23.0.0 | |
| Static files | WhiteNoise | 6.9.0 | manifest storage outside tests |
| Images | Pillow | 12.2.0 | `ImageField` validation of uploads |
| HTTP client | requests | 2.32.5 | geocoding only |
| Config | python-dotenv | 1.2.2 | `.env` loaded in settings |
| Database | SQLite | bundled | no `DATABASE_URL` support |
| Frontend | Bootstrap 5.3.0, Bootstrap Icons 1.11.1, vanilla ES6 | CDN, pinned | no build step |
| CI | GitHub Actions | `ci.yml` | migration check, collectstatic, tests |
| Hosting | Render (free plan) | `render.yaml` | ephemeral disk. `render.live.yaml` is the proposed writable service with a persistent disk |

## Modules
| Module / path | Responsibility | Depends on | Tests |
|---|---|---|---|
| `find_my_gig/settings.py` | Env-driven config, HTTPS hardening, email, Maps keys, `DEMO_MODE` | python-dotenv | `test_hardening.py` |
| `find_my_gig/test_runner.py` | Offline test runner: blocks network sockets and `requests` | Django test runner | used by every test |
| `gigs/models.py` | Musician, Band, Listing, Application, Review, BandInterest, MediaLink; geocoding in `Listing.save()` | requests, Google Geocoding | `test_models.py`, `test_geocoding.py`, `test_map_coordinates.py` |
| `find_my_gig/urls.py`, `gigs/urls.py` | Root routes (`/admin/`, media when `SERVE_MEDIA`), app routes in the `gigs` namespace, stock Django login, logout and password-reset views | Django auth | `test_urls.py`, `test_auth_flows.py` |
| `gigs/views.py` (739 lines) | Home, listings, gig detail, dashboards, apply/withdraw/bookmark, create/delete listing, accept/decline, profile update, inbox, signup | forms, reviews, pagination | `test_views.py`, `test_profile_update.py`, `test_listing_polish.py` |
| `gigs/directory.py` | Public musician and band lists and profiles | pagination | `test_views.py` |
| `gigs/reviews.py` | Review form and eligibility rules (who may review whom) | models | `test_reviews.py` |
| `gigs/forms.py` | Signup and profile forms, input validation | Django forms | indirect only |
| `gigs/demo.py` | `ReadOnlyDemoMiddleware`, demo context, one-click demo login | settings `DEMO_MODE` | `test_demo.py` |
| `gigs/pagination.py`, `gigs/context_processors.py` | Shared pagination helper; profile type and demo flags for templates | models | indirect only |
| `gigs/admin.py` | Django admin registrations | models | `test_demo.py` |
| `templates/gigs/` | 27 pages extending `base.html`, plus `_pagination.html` and reset emails | static | via view tests |
| `static/find_my_gig/` | `style.css`; JS for auth pages, dashboard, gigs, filters, navbar, utils, media state | backend JSON endpoints | `gigs/tests/js/dashboard_profile.test.js` (Node, run from `test_dashboard_js.py`) |
| `population_script.py` | Seeds 10 bands, 30 musicians, 30 listings, applications, reviews; two demo logins | models, picsum.photos | none |

## Data flow
1. **Browse and apply (musician).** `GET /gigs/` filters and paginates listings; `GET /gigs/<id>/` shows detail, map (if a frontend key is set) and review eligibility. `POST /gigs/<id>/apply/` (JSON, CSRF header from cookie) creates an `Application` (unique per musician and listing); withdraw and save/unsave work the same way.
2. **Post and manage a gig (band).** `GET /create-gig/` renders the form; JS posts JSON to `/dashboard/my-listings/create/`. `Listing.save()` geocodes the location synchronously when `GOOGLE_MAPS_BACKEND_KEY` is set. The band accepts or declines applications from its dashboard; ownership is checked on accept, decline and delete.
3. **Review.** After an accepted application, a musician can review the band for that gig and the band can review the musician. `gigs/reviews.py` decides eligibility; DB constraints enforce rating 1 to 5, no self-review and one review per pair (per listing when set).

## Data model
- `User` (stock Django) has at most one `Musician` and at most one `Band` profile (OneToOne each). The role is inferred from which profile exists. Signup creates exactly one, and nothing else creates profiles, so a user with both is only theoretical.
- `Band` 1..n `Listing`; `Listing` n..n `User` through `bookmarks`.
- `Application`: `User` (applicant) to `Listing`, status Pending, Accepted or Declined, unique per pair.
- `Review`: reviewer and reviewee are `User`s, optional `Listing`, rating 1 to 5 with check constraints.
- `BandInterest`: `Band` to `Musician` message (the musician's inbox).
- `MediaLink`: extra URLs for a `Musician` (also a legacy single `Musician.media_link` field).
- 17 migrations in `gigs/migrations/`; 0016 and 0017 contain data checks and fixes for reviews and application status.

## External services and config
| Service | Used for | Config (env var names only) |
|---|---|---|
| Django core | Signing sessions and reset tokens | `DJANGO_SECRET_KEY` (required, no fallback), `DEBUG`, `ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS` |
| Reverse proxy / HTTPS | SSL redirect, secure cookies, HSTS | `BEHIND_PROXY`, `SECURE_SSL` |
| Media serving | Django serves uploads in production | `SERVE_MEDIA` |
| Google Geocoding API | Coordinates for listings | `GOOGLE_MAPS_BACKEND_KEY` |
| Google Maps JavaScript API | Map on gig detail and applications pages | `GOOGLE_MAPS_FRONTEND_KEY` |
| Gmail SMTP | Password reset email; console backend otherwise | `EMAIL_USER`, `EMAIL_PASS` |
| Read-only demo | Blocks non-GET requests, demo banner, one-click logins | `DEMO_MODE` |
| Render | Hosting, generated secret key | `RENDER_EXTERNAL_HOSTNAME` (set by Render), `PYTHON_VERSION` |
| picsum.photos | Seed profile pictures | `SEED_SKIP_IMAGES` to skip |

## Running and deploying
- **Locally:** see `CLAUDE.md` commands and `README.md`. Tests need only `DJANGO_SECRET_KEY`; they run offline.
- **CI:** `.github/workflows/ci.yml` on push to `main` and on every pull request: `makemigrations --check --dry-run`, `collectstatic`, `manage.py test` on Python 3.12.
- **Deploy:** the demo uses the Render blueprint `render.yaml` with `DEMO_MODE=true`. Build: install, collectstatic, migrate, seed. Start: migrate, seed (skips if users exist), `gunicorn find_my_gig.wsgi`. The proposed writable site uses `render.live.yaml` and `scripts/start.sh` (back up the database, migrate, gunicorn), with the database and pictures in `DATA_DIR` on a disk. See `docs/DEPLOY.md`.

## Known limits
- The demo's SQLite file and uploads sit on an ephemeral disk and reset on each deploy. The proposed writable site keeps both on one persistent disk, so it runs as a single instance and stops for a short time on each deploy (ADR-006).
- Seeded gig deadlines are 1 to 60 days after the seed run, and past gigs are hidden, so a database that is not reseeded shows no gigs after about 60 days.
- Profile pictures have no size limit, are served at full size, and stay on disk after they are replaced or the account is deleted.
- Geocoding is a blocking HTTP call inside `Listing.save()` (up to 5 s on the request path). The demo runs gunicorn's default single worker, so one slow call can stall it. The writable site runs 2 workers with 4 threads (`scripts/start.sh`).
- One 739-line `views.py` mixes HTML views, JSON endpoints and validation; JSON endpoints behind `@login_required` answer logged-out calls with an HTML redirect.
- No linter or formatter; style is kept by hand.
- Without SMTP settings, password reset emails go to the console in production.
