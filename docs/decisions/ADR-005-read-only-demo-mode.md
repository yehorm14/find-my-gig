# ADR-005: Read-only demo mode by middleware

- **Status:** accepted
- **Date:** 2026-12-15
- **Advisor review:** Approve with changes (2026-12-15)

## Context
Recorded during onboarding. Portfolio reviewers need to try the app without signing up (issue #5). `gigs/demo.py` adds `ReadOnlyDemoMiddleware`, which, when `DEMO_MODE=true`, rejects every non-GET request except demo sign-in and sign-out and shows a read-only page; `demo_start` logs the visitor in as a fixed seeded musician or band; a context processor shows a demo banner. It is off by default.

## Decision
Provide the public demo as one shared read-only instance controlled by `DEMO_MODE`, rather than per-visitor sandboxes.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| Global read-only middleware (current) | Small, one place to enforce, visitors cannot affect each other | Visitors cannot try write flows (apply, post a gig) |
| Per-visitor sandbox accounts reset periodically | Full write flows | Cleanup jobs, abuse risk, more code |
| Static screenshots and video only | No risk | Not interactive |

## Consequences
Safe as long as `DEMO_MODE=true` is actually set on the public service; `render.yaml` does not set it today, so the demo fails open. The public demo service must set `DEMO_MODE=true` in `render.yaml` (#5).

## Advisor notes
Approve with changes, applied: the middleware is sound (no GET mutates; only `demo_start` and `logout` are allowed), but it fails open because `DEMO_MODE` defaults to off and is absent from `render.yaml`. The public demo service must set `DEMO_MODE=true` in the blueprint (#5).
