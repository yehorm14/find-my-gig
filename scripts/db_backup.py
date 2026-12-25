"""
Back up and restore the SQLite database in DATA_DIR. Standard library only.

    python scripts/db_backup.py release          # copy once per new revision (scripts/start.sh runs it)
    python scripts/db_backup.py create [LABEL]   # copy now
    python scripts/db_backup.py list
    python scripts/db_backup.py restore FILE     # put a copy back (saves the current data first)

Copies use SQLite's online backup, so they are consistent while the site runs.
They hold accounts and gigs, not pictures, and sit on the same disk as the
database: they undo a bad release, they do not protect against losing the disk.
"""
import os
import sqlite3
import sys
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

DATA_DIR = Path(os.environ.get('DATA_DIR') or Path(__file__).resolve().parent.parent)
DB = DATA_DIR / 'db.sqlite3'
BACKUPS = DATA_DIR / 'backups'
LAST_REVISION = BACKUPS / 'last-revision'
KEEP = 10


def copy(source, target):
    with closing(sqlite3.connect(source, timeout=30)) as src, closing(sqlite3.connect(target, timeout=30)) as dst:
        src.backup(dst)


def check(path):
    with closing(sqlite3.connect(f'file:{path}?mode=ro', uri=True)) as con:
        result = con.execute('PRAGMA integrity_check').fetchone()[0]
        if result != 'ok' or not con.execute("SELECT 1 FROM sqlite_master WHERE name='auth_user'").fetchone():
            raise SystemExit(f'{path} is not a healthy copy of the site database ({result})')


def create(label):
    if not DB.exists():
        print('No database yet, nothing to back up.')
        return None
    BACKUPS.mkdir(exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    target = BACKUPS / f'{stamp}-{label}.sqlite3'
    copy(DB, target)
    with closing(sqlite3.connect(target)) as con:
        con.execute('PRAGMA journal_mode=DELETE')  # one self-contained file, no -wal or -shm beside it
    check(target)
    print(f'Backed up to {target}')
    for old in sorted(BACKUPS.glob('*.sqlite3'))[:-KEEP]:
        old.unlink()
    return target


def release(revision):
    """Back up when the revision changes, so a crash loop cannot push out good copies."""
    if revision and LAST_REVISION.exists() and LAST_REVISION.read_text() == revision:
        print('Same revision as the last start, no new backup.')
        return
    create(f'before-{revision[:12] or "unknown"}')
    BACKUPS.mkdir(exist_ok=True)
    LAST_REVISION.write_text(revision)


def restore(path):
    path = Path(path).resolve()
    if not path.is_file():
        raise SystemExit(f'{path} does not exist')
    check(path)
    # Keep the source out of the pruning that create() does.
    with closing(sqlite3.connect(':memory:')) as held:
        with closing(sqlite3.connect(path)) as src:
            src.backup(held)
        create('before-restore')
        with closing(sqlite3.connect(DB, timeout=30)) as dst:
            held.backup(dst)
    check(DB)
    print(f'Restored {path}')


def main(args):
    match args:
        case ['release']:
            release(os.environ.get('RENDER_GIT_COMMIT', ''))
        case ['create']:
            create('manual')
        case ['create', label] if label.replace('-', '').isalnum():
            create(label)
        case ['list']:
            for path in sorted(BACKUPS.glob('*.sqlite3')):
                print(path, path.stat().st_size, 'bytes')
        case ['restore', path]:
            restore(path)
        case _:
            raise SystemExit(__doc__)


if __name__ == '__main__':
    main(sys.argv[1:])
