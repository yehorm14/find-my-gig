# ADR-002: SQLite storage on Render's free plan, reseeded on start

- **Status:** accepted
- **Date:** 2026-12-15
- **Advisor review:** Approve with changes (2026-12-15)

## Context
Recorded during onboarding. `settings.py` uses SQLite at `BASE_DIR/db.sqlite3` and has no `DATABASE_URL` support. Uploaded media is stored on local disk and served by Django when `SERVE_MEDIA=true`. `render.yaml` deploys to Render's free plan, whose disk is not durable across deploys. Restarts most likely return to the build-time snapshot (the build also migrates and seeds), though this is unverified on the live service. The start command still runs `migrate` and `population_script.py` on every start to rebuild demo data. The app's current purpose is a portfolio demo, not a service with real users.

## Decision
For the portfolio demo only, use SQLite and local media on Render's free plan, accept that data resets on restart, and reseed demo data on start.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| SQLite + ephemeral disk + reseed (current) | Free, zero setup, demo always has data | All user data lost on restart; SQLite does not enforce `max_length`; not suitable for real users |
| Managed Postgres via `DATABASE_URL` + object storage for media | Persistent, production-grade | Cost or free-tier limits; new dependencies (`dj-database-url`, `psycopg`, `django-storages`) |
| Render persistent disk with SQLite | Persistence with no code change | Paid plan; single instance only |

## Consequences
Good enough for a read-only portfolio demo. Seeded gig deadlines are 1 to 60 days after the seed run and past gigs are hidden, so the demo needs a reseed or rolling dates to stay populated (#5). If real users are expected, this ADR must be superseded by one choosing Postgres and object storage. Any length or type validation must happen in forms and views because SQLite will not reject oversized strings.

## Advisor notes
Approve with changes, applied: scoped to a demo only; the restart behaviour is stated as a likely build-time snapshot (unverified) rather than an empty disk; added the stale seeded deadlines consequence. If real users are expected, supersede this ADR.
