# ADR-003: Stock Django User with separate Musician and Band profiles

- **Status:** accepted
- **Date:** 2026-12-15
- **Advisor review:** Approve (2026-12-15)

## Context
Recorded during onboarding. The app uses `django.contrib.auth.models.User` with no `AUTH_USER_MODEL` override. Roles are modelled as `Musician` and `Band`, each with a OneToOne to `User`. A user's role is inferred with `hasattr(user, 'musician')` or `hasattr(user, 'band')` in views and in `gigs/context_processors.py`. Reviews and applications point at `User`, not at the profile.

## Decision
Keep the stock `User` and represent roles by which profile row exists.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| Stock User + profile OneToOne (current) | Standard, works with Django auth views and admin | Role logic repeated in many places; nothing stops a user having both profiles; extra queries per request |
| Custom User with a `role` field | One source of truth for role | Swapping the user model mid-project needs a careful migration |
| Stock User + a small `Profile` with `role` | Explicit role without swapping User | Another table and migration |

## Consequences
Works today. A single helper for "what is this user's role" (cached per request) would remove duplicated `hasattr` checks and extra queries. A DB-level guarantee that a user has at most one profile would need a new constraint or a role table.

## Advisor notes
Approve. Signup is the only profile-creation path (`gigs/views.py:312-316`), so a user holding both profiles is theoretical; no constraint needed now.
