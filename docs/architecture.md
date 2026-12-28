# Architecture

_Last updated: 2026-12-28_

Find My Gig is a two-sided marketplace: bands post gigs, musicians browse, apply, bookmark and review them, and bands browse musicians and send them messages. It is one Django project (`find_my_gig`) with one app (`gigs`) that renders templates on the server. Vanilla JavaScript calls a few JSON endpoints.

This page holds what the others do not. For the rest:

- [What exists and where](map.md)
- [How the parts fit together](diagrams/parts.md) and [the data model](diagrams/data.md)
- [What happens at runtime](diagrams/), one page per flow

## Stack

Exact versions are in `requirements.txt` and `requirements-dev.txt`.

| Layer | Technology | Notes |
|---|---|---|
| Language | Python 3.12 | 3.10 is the oldest that runs Django 5.2. macOS ships 3.9 |
| Web framework | Django 5.2 LTS | Stock `User` model |
| Server | gunicorn, WhiteNoise | Hashed static files outside debug mode and tests |
| Images, HTTP, config | Pillow, requests, python-dotenv | requests is used for geocoding and sample pictures |
| Database | SQLite | No `DATABASE_URL` support |
| Frontend | Own stylesheet and fonts for pages in the new layout, Bootstrap 5.3 from a CDN for the others, vanilla JavaScript | No build step. [ADR-007](decisions/ADR-007-own-layout-next-to-bootstrap.md) |

## Outside services

| Service | Used for | Configured by |
|---|---|---|
| Google Geocoding API | Map position of a gig, looked up when it is saved | `GOOGLE_MAPS_BACKEND_KEY` |
| Google Maps JavaScript API | Maps on the gig page and My Applications, and on request in the gig details of the gigs page | `GOOGLE_MAPS_FRONTEND_KEY` |
| Gmail SMTP | Password reset emails | `EMAIL_USER`, `EMAIL_PASS` |
| picsum.photos | Pictures for the sample data | `SEED_SKIP_IMAGES` to skip |
| Render | Hosting | `render.yaml` |

All variables are explained in [DEPLOY.md](DEPLOY.md).

## Delivery

- `ci.yml` runs lint, the migration check, `collectstatic` and the tests on every pull request. `dev-team.yml` runs `devteam check`, which adds types, import rules and documents.
- Render deploys `main` automatically to https://find-my-gig.onrender.com, in read-only demo mode. [What happens on a start](diagrams/render-start.md).

## Known limits

- Data and uploads sit on Render's free-plan disk and are lost on every deploy and restart (ADR-002). Fine for a demo, not for real users.
- Sample gigs close 1 to 60 days after the data was made, and closed gigs are hidden. A site that runs for 60 days without a restart shows none.
- `DEMO_MODE` is off unless it is set. `render.yaml` sets it, so removing that line makes the public site writable.
- Saving a gig waits for Google for up to 5 seconds when a backend key is set.
- `gigs/views.py` mixes pages and JSON actions in about 800 lines.
