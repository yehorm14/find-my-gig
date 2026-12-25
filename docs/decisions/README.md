# Architecture decision records

| ADR | Title | Status | Date |
|---|---|---|---|
| [ADR-001](ADR-001-django-monolith-server-rendered.md) | Single Django app with server-rendered templates and vanilla JS | accepted | 2026-12-15 |
| [ADR-002](ADR-002-sqlite-on-render-free-plan.md) | SQLite storage on Render's free plan, reseeded on start | accepted | 2026-12-15 |
| [ADR-003](ADR-003-stock-user-with-profile-models.md) | Stock Django User with separate Musician and Band profiles | accepted | 2026-12-15 |
| [ADR-004](ADR-004-optional-google-maps-and-offline-tests.md) | Optional Google Maps, geocoding on save, offline tests | accepted | 2026-12-15 |
| [ADR-005](ADR-005-read-only-demo-mode.md) | Read-only demo mode by middleware | accepted | 2026-12-15 |
| [ADR-006](ADR-006-persistent-disk-for-writable-site.md) | SQLite and pictures on a persistent disk for the writable site | proposed | 2026-12-25 |

Status is one of: proposed, accepted, superseded by ADR-NNN, rejected.
New ADRs use `ADR-template.md`. Number them in order: `ADR-001-short-title.md`.
