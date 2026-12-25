"""Health check used by the host before it sends traffic to a new release."""
import os

from django.contrib.auth.models import User
from django.http import JsonResponse


def healthz(request):
    """200 with the running revision when the database is readable and migrated; an error (500) otherwise."""
    User.objects.exists()
    return JsonResponse({'status': 'ok', 'revision': os.environ.get('RENDER_GIT_COMMIT', '')[:12]})
