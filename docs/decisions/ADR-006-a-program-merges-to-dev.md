# ADR-006: A program merges to dev, through pull requests

- **Status:** proposed
- **Date:** 2026-12-27
- **Advisor review:** not asked. It becomes accepted when the owner approves the onboarding task.

## Context
Until now an agent decided when a task was ready and merged it into `dev`. Nothing guaranteed that the tests had run on the combination that landed. The dev-team plugin 1.0 replaces that step with `devteam merge`. GitHub protects `dev` and `main`: both need a pull request and the `test` check, for the owner too. Render deploys `main` automatically.

## Decision
`devteam merge` is the only way into `dev`. It needs a verifier's verdict, runs every check in `.claude/dev-team.json` on the task merged with the newest `dev`, and lands through a pull request. High-risk changes wait for the owner. The owner chose no high-risk paths beyond the ones the plugin always includes.

New development tools, none of them installed on the server: `mypy` with `django-stubs` for types, `import-linter` for the direction of imports, and `uv` to make the Python 3.12 environment, because macOS ships Python 3.9.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| Merge through pull requests (chosen) | Works with the existing branch protection, leaves a record on GitHub | Has to wait for the `test` check |
| The integrator pushes `dev` | Faster | Needs weaker branch protection |
| Local merges only | No GitHub needed | The owner has to publish by hand |

## Consequences
Changes to `gigs/views.py`, `gigs/demo.py`, settings and the sample data merge without the owner unless the task is marked high risk with `--risk high`. The checks run twice on a pull request, in `ci.yml` and in `dev-team.yml`. `ci.yml` stays because branch protection asks for its `test` check.
