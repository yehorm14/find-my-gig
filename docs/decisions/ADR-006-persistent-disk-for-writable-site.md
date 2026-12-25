# ADR-006: SQLite and pictures on a persistent disk for the writable site

- **Status:** proposed
- **Date:** 2026-12-25
- **Advisor review:** pending

## Context
The owner wants a writable site for about 2,000 people a month. Accounts and uploaded pictures must survive a deploy. ADR-002 covers the read-only demo only and says a new decision is needed for real users, suggesting Postgres and object storage.

## Decision
Run the writable site as a second Render service in Frankfurt (`render.live.yaml`). Keep SQLite and local media, and move both to a persistent disk through `DATA_DIR`. SQLite uses WAL, IMMEDIATE transactions and a 20 second timeout. The read-only demo stays on the free plan under ADR-002 and ADR-005. For the writable site, this replaces ADR-002's advice to use Postgres and object storage.

In a local test with 16 sign-ups at a time and two workers of four threads, the old SQLite settings lost 43 of 48 sign-ups to "database is locked". With the new settings all 48 worked.

## Options considered
Prices are Render list prices on 2026-12-25, in USD a month before tax and bandwidth.

| Option | Pros | Cons |
|---|---|---|
| SQLite and media on a 5 GB disk (8.25) | Smallest change, no new dependency, can be tested fully offline | One instance, short downtime per deploy, backups are ours to run |
| Postgres, media on a disk (about 14.55) | Managed backups, recovery to any point in the last 3 days | Two new dependencies, still needs the disk, so the same downtime |
| Postgres and object storage | No downtime, can run several instances | Most work, a second provider, more settings |

## Consequences
- Migrations run when the service starts, not before the deploy, because Render attaches the disk only to the running service. A failing migration therefore means downtime until a rollback.
- `scripts/start.sh` copies the database before each new revision, and `scripts/db_backup.py` restores it.
- The copies sit on the same disk as the database. Render's daily disk snapshots are the only protection against losing it, and Render advises against using them for a database. Before launch, choose a copy off the disk, for example Litestream to Cloudflare R2.
- Move to Postgres and object storage when a second instance is needed, when deploys must not interrupt people, or when losing up to a day of data is not acceptable.

## Advisor notes
Pending.
