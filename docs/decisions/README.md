# Architecture decision records

| ADR | Title | Status | Date |
|---|---|---|---|
| [ADR-001](ADR-001-django-monolith-server-rendered.md) | Single Django app with server-rendered templates and vanilla JS | accepted | 2026-12-15 |
| [ADR-002](ADR-002-sqlite-on-render-free-plan.md) | SQLite storage on Render's free plan, reseeded on start | accepted | 2026-12-15 |
| [ADR-003](ADR-003-stock-user-with-profile-models.md) | Stock Django User with separate Musician and Band profiles | accepted | 2026-12-15 |
| [ADR-004](ADR-004-optional-google-maps-and-offline-tests.md) | Optional Google Maps, geocoding on save, offline tests | accepted | 2026-12-15 |
| [ADR-005](ADR-005-read-only-demo-mode.md) | Read-only demo mode by middleware | accepted | 2026-12-15 |
| [ADR-006](ADR-006-a-program-merges-to-dev.md) | A program merges to dev, through pull requests | proposed | 2026-12-27 |
| [ADR-007](ADR-007-own-layout-next-to-bootstrap.md) | Own layout and stylesheet, next to Bootstrap until every page has moved | proposed | 2026-12-28 |
| [ADR-008](ADR-008-the-glass-slide-is-a-form.md) | The glass slide is an ordinary form with a picture on top | proposed | 2026-12-28 |
| [ADR-009](ADR-009-the-address-names-the-open-gig.md) | The list address names the open gig | proposed | 2026-12-28 |
| [ADR-010](ADR-010-one-message-without-a-database-rule.md) | One message per band and musician, without a database rule | proposed | 2026-12-28 |
| [ADR-011](ADR-011-signed-in-lists-are-the-gig-list.md) | The signed-in lists work like the gig list | proposed | 2026-12-28 |

Status is one of: proposed, accepted, superseded by ADR-NNN, rejected.
New ADRs use `ADR-template.md`. Number them in order: `ADR-001-short-title.md`.
