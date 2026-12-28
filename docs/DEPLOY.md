# Configuration and deployment

## Environment variables

Read from the environment or a local `.env` file (see `.env.example`).

| Variable | Purpose |
| --- | --- |
| `DJANGO_SECRET_KEY` | Required. |
| `DEBUG` | `true` for local development. Defaults to false. |
| `ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS` | Comma-separated lists. |
| `BEHIND_PROXY` | `true` behind a TLS-terminating proxy such as Render. Trusts `X-Forwarded-Proto`. |
| `SERVE_MEDIA` | `true` to serve uploaded profile pictures through Django when `DEBUG=false`. Demo only: the files sit on the host's disk, which is ephemeral on Render. |
| `SECURE_SSL` | Defaults to true when `DEBUG=false`: secure cookies, HTTPS redirect and a one-hour HSTS header. Set `false` to run a production-mode build over plain http locally. |
| `DEMO_MODE` | `true` turns the site into a read-only portfolio demo (see below). Defaults to false. |
| `GOOGLE_MAPS_FRONTEND_KEY`, `GOOGLE_MAPS_BACKEND_KEY` | Optional. Enable maps and geocoding. Without them geocoding is skipped, the gig details have no map and My Applications shows a placeholder. |
| `EMAIL_USER`, `EMAIL_PASS` | Optional. Gmail SMTP credentials. Without them, password-reset emails print to the console when `DEBUG=true`; with `DEBUG` off they are not sent at all (so reset links never reach the logs), and startup shows system check warning `gigs.W001`. |
| `DEFAULT_FROM_EMAIL` | Optional. Sender address for outgoing email. Default `Find My Gig <noreply@findmygig.local>`. |

Generate a secret key:

```bash
python -c "from django.core.management.utils import get_random_secret_key; print(get_random_secret_key())"
```

## Demo data

`python population_script.py` seeds 10 bands, 30 musicians, gigs, applications and reviews. It downloads profile pictures from picsum.photos and skips them when offline.

- It only seeds when no non-admin users exist. `--reset` deletes all non-admin users first.
- With `DEBUG=true` (local development), only `band_user_1` and `musician_1` can log in (password `Password123!`). With `DEBUG` off, as on Render, every seeded account has an unusable password; the read-only demo signs visitors in without one.
- Seeded users have `@example.com` emails, a domain reserved for examples, so no mail can reach a real inbox.

## Read-only portfolio demo

With `DEMO_MODE=true` (off by default in the code; `render.yaml` sets it, and the public demo at https://find-my-gig.onrender.com runs with it):

- Anyone can browse gigs, musicians and bands without an account. A banner labels everything as generated sample data.
- "Try as musician" / "Try as band" sign the visitor in as the seeded `musician_1` or `band_user_1` to show both dashboards.
- The server rejects every non-GET request (HTTP 403) except demo sign-in and sign-out, for all visitors including real accounts and the admin. Sign-up, password login, profile edits, applications, reviews and listing changes therefore cannot run, nothing is written to the shared database, and one visitor cannot change what another sees. Edits do not persist.
- Maps need no key: without `GOOGLE_MAPS_FRONTEND_KEY` the gig details simply have no map. With a key, Google counts each map that is drawn: one for each visit to the page of a gig that has coordinates, one for each gig in My Applications, and beside the list or in the sheet one for each press on Show map.
- Cold start: `render.yaml` runs `migrate` and `population_script.py` on every start. The seed uses a fixed random seed and skips if users exist. Set `SEED_SKIP_IMAGES=true` to skip the picture downloads.

## Production-mode run

```bash
python manage.py collectstatic --noinput   # hashed, compressed files served by WhiteNoise
python manage.py migrate
gunicorn find_my_gig.wsgi
```

Set `SECURE_SSL=false` if you are not behind HTTPS.

## Render

`render.yaml` builds with `pip install`, `collectstatic`, `migrate` and the population script. On every start it runs `migrate --noinput` and the population script, then `gunicorn find_my_gig.wsgi`. Set `ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS` and the Maps keys in the Render dashboard. `render.yaml` sets `DEMO_MODE=true` for the public read-only demo; remove it for a normal site.

SQLite and uploaded media live on Render's ephemeral disk, so all data, including the demo data, resets on each deploy and restart. That suits a demo and not real use.
