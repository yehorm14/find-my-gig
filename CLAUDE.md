# Find My Gig

Django web app where bands post gigs and musicians find, apply for and review them (team university project, now maintained as a portfolio piece).

## Read first
- `PROGRESS.md`: where things stand and what is next. Read before doing anything.
- `docs/map.md`: what exists and where. Look here before writing anything new.
- `docs/features.md`: how to run the app and see each feature work.
- `docs/diagrams/`: what happens at runtime, the parts and the data model.
- `docs/architecture.md`: stack, configuration, delivery and known limits.
- `docs/engineering.md`: branch rules, testing, definition of done, security.
- `docs/decisions/`: architecture decision records (ADRs). Do not contradict an accepted ADR without a new one.
- `docs/DEPLOY.md`: environment variables, Render deploy, read-only demo mode.

## Commands
- Install: `python -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt`
- Run locally: `cp .env.example .env` (set `DJANGO_SECRET_KEY`), then `python manage.py migrate && python population_script.py && python manage.py runserver`
- Test (full suite): `DJANGO_SECRET_KEY=dev-team-test-only python manage.py test`
- Test (one area): `DJANGO_SECRET_KEY=dev-team-test-only python manage.py test gigs.tests.test_views`
- Everything that must pass before a merge: `devteam check` (settings in `.claude/dev-team.json`; needs `uv`)
- Migration check (CI runs it): `DJANGO_SECRET_KEY=dev-team-test-only python manage.py makemigrations --check --dry-run`
- Lint, types, import rules: `ruff check .`, `mypy` (needs `DJANGO_SECRET_KEY`), `lint-imports`. Setup for lint: `pip install -r requirements-dev.txt && ruff check .` (CI runs it before the tests; `ruff check . --fix` fixes imports). Formatting is not enforced.

## Rules
- Never commit to or push `main` or `dev`. Work on `task/*` branches from `dev`, made with `devteam task new`.
- Render deploys `main` automatically, so merging a release puts it live.
- Test in stages: run the tests for what you changed first, the full suite once before review.
- Tests must stay offline. `find_my_gig/test_runner.py` blocks network access; mock `requests` for any external call.
- Every model change ships with its migration; CI fails on missing migrations.
- No secrets in code, logs or commits. Config comes from environment variables (see `.env.example` and `docs/DEPLOY.md`).
- Do not read `.env` files.
- Keep changes scoped to the task. Note other problems as follow-ups instead of fixing them on the side.
- Dates as YYYY-MM-DD. No em dashes in docs.

## Workflow
This repo uses the dev-team plugin: `/dev-team:start-lead` to begin a session, `/dev-team:sprint` to work through the plan, `/dev-team:handoff` to end it. A builder works on `task/*`, a verifier runs the result, and the integrator merges it into `dev` through a pull request once it is tested with the newest `dev`. High-risk work waits for the owner to type `/dev-team:approve <task>`.
