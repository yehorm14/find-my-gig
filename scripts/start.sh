#!/usr/bin/env bash
# Start command on Render. Migrations run here, not in a pre-deploy command,
# because Render only attaches the persistent disk to the running service.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ ! -d "${DATA_DIR:?DATA_DIR must be the persistent disk mount path}" ] || [ ! -w "$DATA_DIR" ]; then
  echo "DATA_DIR ($DATA_DIR) is missing or not writable. Is the disk attached?" >&2
  exit 1
fi

python scripts/db_backup.py release
python manage.py migrate --noinput

# Threads, so one slow request (an upload, or a geocoding call of up to 5 s)
# does not stall the site.
exec gunicorn find_my_gig.wsgi --workers "${GUNICORN_WORKERS:-2}" --threads "${GUNICORN_THREADS:-4}"
