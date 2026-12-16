from django.apps import AppConfig


class GigsConfig(AppConfig):
    """
    Configuration for the primary 'gigs' application.
    """
    default_auto_field = "django.db.models.BigAutoField"
    name = "gigs"
    def ready(self):
        from gigs import checks  # noqa: F401  (registers the system checks)
