# ADR-004: Optional Google Maps, geocoding on save, offline tests

- **Status:** accepted
- **Date:** 2026-12-15
- **Advisor review:** Approve (2026-12-15)

## Context
Recorded during onboarding. `Listing.save()` calls the Google Geocoding API with `requests` (5 s timeout) when the location text changes and `GOOGLE_MAPS_BACKEND_KEY` is set; failures are logged, never raised. Pages load the Maps JavaScript API only when `GOOGLE_MAPS_FRONTEND_KEY` is set and otherwise show a placeholder. Tests use `find_my_gig/test_runner.py`, which blocks network sockets and `requests`, so geocoding is always mocked.

## Decision
Keep Google Maps optional, controlled by two separate keys, geocode synchronously in `Listing.save()`, and keep the test suite fully offline.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| Geocode in `save()` synchronously (current) | Simple, coordinates ready immediately | Adds up to 5 s to a request; side effect hidden in the model; no-key path keeps stale coordinates (#35) |
| Geocode in the view or a service function after save | Explicit, easier to test | Every save path must call it |
| Background job queue | No request latency | Needs a worker and broker; too heavy for this app |

## Consequences
The app runs with no keys at all, which suits the demo. Issue #35 fixes stale coordinates. If geocoding latency matters, move the call into an explicit service function first; a queue is not justified at this scale.

## Advisor notes
Approve. Synchronous geocoding is fine at this scale. Caveat recorded: gunicorn runs with default workers, so one slow geocode can stall the site.
