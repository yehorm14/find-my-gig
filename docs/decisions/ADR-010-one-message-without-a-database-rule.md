# ADR-010: One message per band and musician, without a database rule

- **Status:** proposed
- **Date:** 2026-12-28
- **Advisor review:** pending

## Context
A band may send each musician one message (#82). `BandInterest` has no unique constraint, and the redesign does not change the data model. Looking for an earlier message and then adding one lets two requests at the same moment both through.

## Decision
`send_interest` first locks the row of the band, then looks, then adds, in one transaction. The lock is an update that changes nothing, because SQLite ignores `select_for_update`. Other requests of the same band wait for it.

The message is written in the profile itself, not in a dialog, so the panel, the sheet and the full page share one form and no dialog opens on top of the sheet.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| Lock the band first (chosen) | No migration, works on SQLite and other databases | A rule in the code, which other code that adds a message has to follow |
| Unique constraint | The database keeps the rule everywhere | A migration, and a decision about messages that are already double |
| Only look before adding | Simple | Two tabs at the same moment send two messages |

## Consequences
A musician who deletes a message from the inbox can be written to again, as before. When the data model may change, replace the lock with a unique constraint.

## Advisor notes
None yet.
