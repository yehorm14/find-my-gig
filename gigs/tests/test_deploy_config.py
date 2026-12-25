"""Persistent storage settings, health check and database backups (ADR-006)."""
import os
import sqlite3
import subprocess
import sys
import tempfile
from contextlib import closing
from pathlib import Path

from django.conf import settings
from django.test import SimpleTestCase, TestCase, override_settings

SCRIPT = Path(settings.BASE_DIR) / 'scripts' / 'db_backup.py'


class HealthCheckTests(TestCase):
    @override_settings(SECURE_SSL_REDIRECT=True, SECURE_REDIRECT_EXEMPT=[r'^healthz$'])
    def test_answers_over_plain_http(self):
        response = self.client.get('/healthz')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['status'], 'ok')


class DataDirTests(SimpleTestCase):
    def test_database_and_pictures_follow_data_dir(self):
        code = ('from find_my_gig import settings as s; '
                'print(s.DATABASES["default"]["NAME"]); print(s.MEDIA_ROOT)')
        env = {**os.environ, 'DATA_DIR': '/var/data', 'DJANGO_SECRET_KEY': 'test-only'}
        result = subprocess.run([sys.executable, '-c', code], cwd=settings.BASE_DIR, env=env,
                                capture_output=True, text=True, check=True)
        self.assertEqual(result.stdout.split(), ['/var/data/db.sqlite3', '/var/data/media'])


class BackupScriptTests(SimpleTestCase):
    def setUp(self):
        # Same journal mode as the site, which leaves -wal and -shm files around.
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)
        with closing(sqlite3.connect(self.dir / 'db.sqlite3')) as con:
            con.execute('PRAGMA journal_mode=WAL')
            con.execute('CREATE TABLE auth_user (name TEXT)')
            con.execute("INSERT INTO auth_user VALUES ('original')")
            con.commit()

    def run_script(self, *args, revision='', check=True):
        env = {**os.environ, 'DATA_DIR': str(self.dir), 'RENDER_GIT_COMMIT': revision}
        return subprocess.run([sys.executable, str(SCRIPT), *args], env=env,
                              capture_output=True, text=True, check=check)

    def copies(self):
        return sorted((self.dir / 'backups').glob('*.sqlite3'))

    def test_one_copy_per_revision_change(self):
        for revision in ('aaa', 'aaa', 'bbb', 'aaa'):
            self.run_script('release', revision=revision)
        self.assertEqual([c.stem.split('Z-')[1] for c in self.copies()],
                         ['before-aaa', 'before-bbb', 'before-aaa'])
        self.assertEqual(len(list((self.dir / 'backups').iterdir())), 4)  # the copies and last-revision only

    def test_restore_brings_back_data_and_keeps_the_replaced_data(self):
        self.run_script('create')
        db = self.dir / 'db.sqlite3'
        with closing(sqlite3.connect(db)) as con:
            con.execute("UPDATE auth_user SET name = 'damaged'")
            con.commit()
        self.run_script('restore', str(self.copies()[0]))
        with closing(sqlite3.connect(db)) as con:
            self.assertEqual(con.execute('SELECT name FROM auth_user').fetchone()[0], 'original')
        with closing(sqlite3.connect(self.copies()[-1])) as con:
            self.assertEqual(con.execute('SELECT name FROM auth_user').fetchone()[0], 'damaged')

    def test_restore_refuses_a_file_that_is_not_the_site_database(self):
        other = self.dir / 'other.sqlite3'
        with closing(sqlite3.connect(other)) as con:
            con.execute('CREATE TABLE unrelated (x)')
        self.assertNotEqual(self.run_script('restore', str(other), check=False).returncode, 0)
