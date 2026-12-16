# Engineering policy

## Branches
- `main`: releases only. Changed only by the owner merging a pull request. CI must be green.
- `dev`: integration. The lead merges reviewed task branches here.
- `task/<issue>-<slug>`: one branch per task, created from `dev`, one implementer each.

## Definition of done
A task is done when all of these hold:
1. Every acceptance criterion is met and has a test that proves it.
2. The full test suite passes on the task branch and again on `dev` after the merge.
3. `makemigrations --check --dry-run` passes (no missing migrations).
4. The reviewer approved it (no open blocking issues).
5. Docs are updated where behaviour, commands, env vars or architecture changed (`README.md`, `docs/DEPLOY.md`, `docs/architecture.md`, `.env.example`).
6. The linked issue is updated (checklist ticked or comment with the evidence).

## Testing (staged)
- During work: run only the tests for the area being changed: `DJANGO_SECRET_KEY=dev-team-test-only python manage.py test gigs.tests.test_views`.
- Before review: run the full suite once: `DJANGO_SECRET_KEY=dev-team-test-only python manage.py test`.
- A fix to a failing stage reruns that stage, not everything.
- New behaviour gets a test; a bug fix gets a regression test that failed before the fix.
- Tests must not touch the network. The custom runner (`find_my_gig/test_runner.py`) blocks sockets and `requests`; use `unittest.mock` for Google APIs and any other HTTP call.
- The Node test `gigs/tests/js/dashboard_profile.test.js` runs from `test_dashboard_js.py` and is skipped when `node` is missing; install Node locally if you change dashboard JS.

## Code standards
Conventions found in the repo. `ruff check .` (config in `pyproject.toml`: pyflakes, pycodestyle errors and isort; migrations excluded) runs in CI before the tests; there is no formatter, so match the surrounding code:
- **Layout:** one Django app, `gigs`. Views in `gigs/views.py` (plus `directory.py` for public lists and `demo.py` for demo mode), validation in `gigs/forms.py`, review eligibility in `gigs/reviews.py`, shared helpers in `gigs/pagination.py` and `gigs/context_processors.py`. Tests in `gigs/tests/test_<area>.py`, one file per area.
- **Python:** PEP 8 style, 4-space indents, snake_case functions, PascalCase models, function-based views with docstrings. Imports grouped stdlib, Django, local. Use `logging.getLogger(__name__)`, not `print`.
- **URLs:** named routes in the `gigs` namespace (`gigs:dashboard`); refer to them with `reverse()` and `{% url %}`, never hard-coded paths.
- **JSON endpoints:** POST only, CSRF token sent in the `X-CSRFToken` header (see `static/find_my_gig/js/utils.js`), respond with `JsonResponse`. Check ownership with `get_object_or_404` scoped to the current user's band or musician.
- **Templates:** extend `gigs/base.html`; blocks `title_block`, `navbar`, `body_block`, `scripts_block`. Keep JS in `static/find_my_gig/js/`, not inline. Never use `|safe` on user content; write user text into the DOM with `textContent`.
- **Models:** every change ships with a migration. Put integrity rules in `Meta.constraints` as well as forms. Data migrations use `RunPython` with a reverse function.
- **Config:** every setting comes from an environment variable read in `settings.py`, documented in `.env.example` and `docs/DEPLOY.md`.

## Security
- No secrets in the repo. Use environment variables and keep `.env.example` current.
- Validate all external input. Use the ORM; no raw SQL with string formatting.
- Auth and permission checks on every protected route; ownership checks on every object a user changes.
- Uploads go through `forms.ImageField` (Pillow validation).
- Seeded or demo accounts with known passwords must never be writable on a public deploy (see `docs/DEPLOY.md` demo mode).
- New dependencies need a reason in the PR and, if runtime, an ADR. Pin exact versions in `requirements.txt`.

## Review
- The reviewer checks correctness, security, tests, conventions and docs, in that order.
- Two rejections of the same task escalate it (stronger model or split), per the lead playbook.

## Decisions
Architecture decisions are recorded as ADRs in `docs/decisions/` and reviewed by the senior advisor.

## CI and repository settings
- `.github/workflows/ci.yml` runs with read-only `contents` permission, pins every action to a full commit SHA (tag in a comment), and has a 15-minute timeout. Dependabot (`.github/dependabot.yml`) updates the pinned actions and the pip requirements weekly.
- Repository settings the owner keeps on (GitHub Settings): branch protection on `main` requiring the `test` check and blocking force pushes and deletion, with no required reviewers (solo maintainer); Dependabot alerts and security updates; CodeQL default setup; secret scanning and push protection.
