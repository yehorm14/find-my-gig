"""Issue #41: password-reset email is safe when SMTP is not configured."""
from django.test import SimpleTestCase, override_settings

from find_my_gig.settings import email_backend_for
from gigs.checks import email_configured

SMTP = 'django.core.mail.backends.smtp.EmailBackend'
CONSOLE = 'django.core.mail.backends.console.EmailBackend'
DUMMY = 'django.core.mail.backends.dummy.EmailBackend'


class EmailBackendChoiceTests(SimpleTestCase):
    def test_smtp_when_credentials_are_set(self):
        self.assertEqual(email_backend_for(False, 'u@example.com', 'pw'), SMTP)
        self.assertEqual(email_backend_for(True, 'u@example.com', 'pw'), SMTP)

    def test_console_in_local_development_without_credentials(self):
        self.assertEqual(email_backend_for(True, None, None), CONSOLE)

    def test_production_without_credentials_never_prints_reset_links(self):
        self.assertEqual(email_backend_for(False, None, None), DUMMY)
        self.assertEqual(email_backend_for(False, 'u@example.com', ''), DUMMY)


class EmailSystemCheckTests(SimpleTestCase):
    @override_settings(DEBUG=False, EMAIL_BACKEND=DUMMY)
    def test_warns_when_production_has_no_smtp(self):
        self.assertEqual([w.id for w in email_configured(None)], ['gigs.W001'])

    @override_settings(DEBUG=False, EMAIL_BACKEND=SMTP)
    def test_silent_with_smtp(self):
        self.assertEqual(email_configured(None), [])

    @override_settings(DEBUG=True, EMAIL_BACKEND=CONSOLE)
    def test_silent_in_local_development(self):
        self.assertEqual(email_configured(None), [])
