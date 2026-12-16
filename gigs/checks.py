"""Startup system checks for deployment configuration."""
from django.conf import settings
from django.core.checks import Warning, register

DUMMY_EMAIL_BACKEND = 'django.core.mail.backends.dummy.EmailBackend'


@register()
def email_configured(app_configs, **kwargs):
    """Warn when a non-DEBUG deploy has no SMTP, so password-reset emails are dropped."""
    if settings.EMAIL_BACKEND == DUMMY_EMAIL_BACKEND and not settings.DEBUG:
        return [Warning(
            'EMAIL_USER and EMAIL_PASS are not set, so password-reset emails are not sent.',
            hint='Set EMAIL_USER and EMAIL_PASS (see docs/DEPLOY.md) to enable them.',
            id='gigs.W001',
        )]
    return []
