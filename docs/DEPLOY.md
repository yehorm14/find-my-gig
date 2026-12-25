# Configuration and deployment

## Environment variables

Read from the environment or a local `.env` file (see `.env.example`).

| Variable | Purpose |
| --- | --- |
| `DJANGO_SECRET_KEY` | Required. |
| `DEBUG` | `true` for local development. Defaults to false. |
| `ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS` | Comma-separated lists. |
| `BEHIND_PROXY` | `true` behind a TLS-terminating proxy such as Render. Trusts `X-Forwarded-Proto`. |
| `DATA_DIR` | Folder for `db.sqlite3`, `media/` and `backups/`. Defaults to the project folder. In production it must be the mount path of a persistent disk (`/var/data` in `render.live.yaml`), or accounts and pictures are lost on each deploy. |
| `SERVE_MEDIA` | `true` to serve uploaded profile pictures through Django when `DEBUG=false`. The files sit in `DATA_DIR/media`. |
| `GUNICORN_WORKERS`, `GUNICORN_THREADS` | Optional, read by `scripts/start.sh`. Default 2 workers with 4 threads each. |
| `SECURE_SSL` | Defaults to true when `DEBUG=false`: secure cookies, HTTPS redirect and a one-hour HSTS header. Set `false` to run a production-mode build over plain http locally. |
| `DEMO_MODE` | `true` turns the site into a read-only portfolio demo (see below). Defaults to false. |
| `GOOGLE_MAPS_FRONTEND_KEY`, `GOOGLE_MAPS_BACKEND_KEY` | Optional. Enable maps and geocoding. Without them geocoding is skipped and maps show a placeholder. |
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
- Maps need no key: without `GOOGLE_MAPS_FRONTEND_KEY` the gig page shows a "Map not configured" placeholder.
- Cold start: `render.yaml` runs `migrate` and `population_script.py` on every start. Never run the seed script against the real site's `DATA_DIR`: on an empty database it adds 40 sample users and deletes uploaded pictures. The seed uses a fixed random seed and skips if users exist. Set `SEED_SKIP_IMAGES=true` to skip the picture downloads.

## Production-mode run

```bash
python manage.py collectstatic --noinput   # hashed, compressed files served by WhiteNoise
python manage.py migrate
gunicorn find_my_gig.wsgi
```

Set `SECURE_SSL=false` if you are not behind HTTPS.

## Render: the demo

`render.yaml` is the public read-only demo on the free plan. It builds, migrates and seeds sample data on every start. SQLite and uploads sit on an ephemeral disk, so everything resets on each deploy and restart. That suits a demo and not real use.

## Render: a writable site for real users

Not in use yet. `render.live.yaml` describes a second, separate service, `find-my-gig-live`, so the demo stays as it is. It is one paid web service (`0.5c-512mb`) with a 5 GB persistent disk at `/var/data`. See [ADR-006](decisions/ADR-006-persistent-disk-for-writable-site.md) for why.

- The build installs packages and collects static files. It cannot see the disk, so it must not migrate or seed.
- `scripts/start.sh` refuses to start without the disk, copies the database to `/var/data/backups/` when the revision changed (the newest 10 copies are kept), migrates, then starts gunicorn.
- `/healthz` returns 200 and the running commit when the database can be read. It does not prove that writes work, so do the smoke test too.
- Each deploy stops the site for a short time, because a disk can only be attached to one instance.
- The site starts empty: no demo gigs, musicians or bands.
- Before inviting anyone: limit and shrink uploaded pictures and remove their location data, delete pictures when they are replaced or the account goes, set up email, limit login and sign-up attempts, and add a privacy notice.

### Release

Merging `render.live.yaml` does nothing by itself. Creating a Blueprint from it in Render starts billing.

1. In Render, create a new Blueprint from this repository, branch `main`, and set its Blueprint path to `render.live.yaml`. The region is Frankfurt and cannot be changed later without a new service.
2. Render asks for the `sync: false` values. Fill in `EMAIL_USER`, `EMAIL_PASS` (a Gmail app password) and `DEFAULT_FROM_EMAIL`, because without them nobody can reset a password. Leave the Maps keys empty if you don't use them.
3. Apply it. Wait for `https://<host>/healthz` to show the new commit.
4. In the Render Shell run `python manage.py createsuperuser`.
5. Smoke test: sign up as a band and as a musician, upload a picture for each, post a gig, apply to it, request a password reset.
6. Deploy the same commit again (Manual Deploy). Log in again and check that the accounts, the gig and both pictures are still there. Do not invite people before this passes.

### Undo a bad release

A rollback puts back the code, start command and environment variables of the older deploy. It never changes the disk, so new accounts and pictures stay, and so do database changes made by a migration.

1. If the site is writing bad data, turn on Maintenance Mode (service Settings).
2. Did the bad release add a migration? If yes, and it can be reversed, open the Shell **while the bad release is still running** and go back to the older release's last migration, for example `python manage.py migrate gigs 0018`. The older code does not have the newer migration files, so it cannot do this. Without this step old code can fail on the new tables even though `/healthz` is green.
3. Deploys page, choose the last good deploy, Rollback. If the bad release does not start at all, do this first. The Hobby workspace keeps the last 5 builds.
4. If the migration could not be reversed or data was damaged, restore the copy taken before that release:

   ```bash
   python scripts/db_backup.py list
   python scripts/db_backup.py restore /var/data/backups/<time>-before-<bad commit>.sqlite3
   ```

   Everything written after that copy is undone, new sign-ups included. The replaced data is saved as `...-before-restore.sqlite3`. Pictures are not touched.
5. Check `/healthz` for the old commit, repeat the smoke test, then turn Maintenance Mode off.
6. The rollback switched automatic deploys off. Fix the code first, then switch them on again in Settings. Do not run a Blueprint sync or a normal deploy before that, because it would bring the bad release back.

**Undoing the first release.** There is no earlier deploy to go back to. Suspend the service, which leaves the demo untouched and keeps the disk, fix the problem and deploy again. Before anyone has signed up you can also delete the service. Deleting the service or its disk deletes all the data.

**Losing the disk.** Render takes a snapshot of the disk each day and keeps it for 7 days. Restoring one takes the database and the pictures back together. Render warns against restoring a snapshot under a running database, so afterwards restore the newest copy in `backups/` as in step 4. Before a risky release, also download a copy (`python scripts/db_backup.py create`, then fetch the file over SSH).
