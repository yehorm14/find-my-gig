import shutil
import subprocess
from pathlib import Path

from django.test import SimpleTestCase


class SharedScriptTests(SimpleTestCase):
    """Runs the Node tests for what every page tells people and for ended sessions."""

    def test_pages_only_report_what_the_server_confirmed(self):
        node = shutil.which('node')
        if node is None:
            self.skipTest('node is not installed')
        script = Path(__file__).parent / 'js' / 'honest_messages.test.js'
        result = subprocess.run([node, str(script)], capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_401_redirects_to_login_and_stops_callers(self):
        node = shutil.which('node')
        if node is None:
            self.skipTest('node is not installed')
        script = Path(__file__).parent / 'js' / 'auth_redirect.test.js'
        result = subprocess.run([node, str(script)], capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
