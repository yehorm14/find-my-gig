# Progress

## Current state
- **As of:** 2026-12-15
- **Branch status:** `main` = last owner-approved release; `dev` = integration (created by `/dev-team:start-lead` if missing).
- **Health:** ok. Green CI, 197 tests, strict env config; deployment is the weak area (demo mode not enforced, seeded gigs expire, no live URL). See `docs/onboarding/DIAGNOSIS.md`.
- **Next up:** owner resolves private security items; merge PR #36 (#34); ship the read-only demo (#5); fix #35; input validation in JSON endpoints.

## Session log (newest first)

### 2026-12-15: Onboarding
- **Done:** documentation created (`CLAUDE.md`, `docs/architecture.md`, `docs/engineering.md`, ADR-001 to ADR-005); diagnosis written and reviewed by the senior advisor; 5 open issues triaged (all kept, #5 narrowed); 7 new issues proposed and ranked in `docs/onboarding/issue-triage.md`.
- **In progress:** none.
- **Blocked:** local install and test baseline awaiting owner OK (CI is green on `main`); private security items need owner action.
- **Decisions:** [ADR-001](docs/decisions/ADR-001-django-monolith-server-rendered.md), [ADR-002](docs/decisions/ADR-002-sqlite-on-render-free-plan.md), [ADR-003](docs/decisions/ADR-003-stock-user-with-profile-models.md), [ADR-004](docs/decisions/ADR-004-optional-google-maps-and-offline-tests.md), [ADR-005](docs/decisions/ADR-005-read-only-demo-mode.md)
- **Next session:** merge PR #36, then #5 (demo deploy), #35, then issue A (input validation).
