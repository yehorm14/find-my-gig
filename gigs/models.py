import logging

import requests
from django.conf import settings
from django.contrib.auth.models import User
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

logger = logging.getLogger(__name__)

GEOCODE_URL = 'https://maps.googleapis.com/maps/api/geocode/json'
GEOCODE_TIMEOUT_SECONDS = 5

# ==========================================
# MIXINS & ABSTRACT CLASSES
# ==========================================

class ReviewBadgeMixin:
    """
    Mixin to provide dynamic community badges based on review counts.
    Requires the model to have a OneToOneField to the User model.
    """
    @property
    def community_badge(self):
        """
        Dynamically calculates the user's community badge based on 
        the number of reviews they have submitted.
        """
        if not hasattr(self, 'user'):
            return None
            
        review_count = self.user.reviews_written.count()
        
        if review_count >= 20:
            return {'level': 'Gold', 'color': '#FFD700', 'text': 'Gold Reviewer 🌟'}
        elif review_count >= 10:
            return {'level': 'Silver', 'color': '#C0C0C0', 'text': 'Silver Reviewer 🥈'}
        elif review_count >= 5:
            return {'level': 'Bronze', 'color': '#CD7F32', 'text': 'Bronze Reviewer 🥉'}
        
        return None


# ==========================================
# USER PROFILE MODELS
# ==========================================

class Musician(ReviewBadgeMixin, models.Model):
    """
    Profile model for individual musicians.
    """
    user = models.OneToOneField(User, on_delete=models.CASCADE)
    instruments = models.CharField(max_length=100)
    bio = models.CharField(max_length=500)
    age = models.IntegerField(null=True, blank=True)

    profile_picture = models.ImageField(
        upload_to='profile_images', 
        blank=True
    )
    media_link = models.URLField(blank=True)
    location = models.CharField(max_length=100)

    def __str__(self):
        return self.user.username


class Band(ReviewBadgeMixin, models.Model):
    """
    Profile model for bands seeking musicians or gigs.
    """
    user = models.OneToOneField(User, on_delete=models.CASCADE)
    name = models.CharField(max_length=50)
    location = models.CharField(max_length=100)
    bio = models.CharField(max_length=500)
    profile_picture = models.ImageField(
        upload_to='profile_images', 
        blank=True
    )

    def __str__(self):
        return self.name


# ==========================================
# GIG & LISTING MODELS
# ==========================================

class Listing(models.Model):
    """
    Represents a specific gig or open position posted by a Band.
    """
    band = models.ForeignKey(Band, on_delete=models.CASCADE)
    title = models.CharField(max_length=50)
    req_instruments = models.CharField(max_length=100)
    deadline = models.DateField()
    is_urgent = models.BooleanField()
    description = models.TextField(max_length=1000, default="No description provided.") 
    location = models.CharField(max_length=100, default="TBC") 
    bookmarks = models.ManyToManyField(User, related_name='saved_gigs', blank=True)
    latitude = models.FloatField(null=True, blank=True)
    longitude = models.FloatField(null=True, blank=True)
    # The location string the stored coordinates belong to. Prevents re-geocoding
    # on every save and detects when the location text has been edited.
    geocoded_location = models.CharField(max_length=100, blank=True, default='', editable=False)

    def save(self, *args, **kwargs):
        """
        Overrides the default save method to automatically fetch 
        and save latitude and longitude using the Google Maps API.
        """
        if self.location and self.location != self.geocoded_location:
            if self.geocoded_location == '' and self.latitude is not None:
                # Coordinates were supplied explicitly (e.g. seed data): keep them.
                self.geocoded_location = self.location
            else:
                self._geocode()

        super().save(*args, **kwargs)

    def _geocode(self):
        """
        Look up latitude/longitude for self.location and remember which
        location string was looked up. Without a backend API key it only
        clears the outdated coordinates (so a key added later still works). Failures are
        logged, never raised, so saving a listing always works.
        """
        # Old coordinates belong to the old location text, so they go either way.
        self.latitude = None
        self.longitude = None

        api_key = settings.GOOGLE_MAPS_BACKEND_KEY
        if not api_key:
            # Forget which text was geocoded, so any location (even one that was
            # geocoded before) gets a lookup once a key is configured.
            self.geocoded_location = ''
            logger.info("GOOGLE_MAPS_BACKEND_KEY not set; skipping geocoding for '%s'", self.location)
            return

        self.geocoded_location = self.location

        try:
            response = requests.get(
                GEOCODE_URL,
                params={'address': self.location, 'key': api_key},
                timeout=GEOCODE_TIMEOUT_SECONDS,
            ).json()
        except (requests.exceptions.RequestException, ValueError) as e:
            # Only the type: the text of a requests error can hold the URL with the API key.
            logger.error("Geocoding request failed for '%s': %s", self.location, type(e).__name__)
            return

        if response.get('status') == 'OK':
            geometry = response['results'][0]['geometry']['location']
            self.latitude = geometry['lat']
            self.longitude = geometry['lng']
        else:
            error_msg = response.get('error_message', 'No specific error message provided')
            logger.error("Geocoding failed for '%s': %s - %s", self.location, response.get('status'), error_msg)

    def __str__(self):
        return self.title


# ==========================================
# INTERACTION & RELATIONSHIP MODELS
# ==========================================

class Application(models.Model):
    PENDING = 'Pending'
    ACCEPTED = 'Accepted'
    DECLINED = 'Declined'
    STATUS_CHOICES = [
        (PENDING, 'Pending'),
        (ACCEPTED, 'Accepted'),
        (DECLINED, 'Declined'),
    ]

    applicant = models.ForeignKey(User, on_delete=models.CASCADE, related_name="applications_sent")
    listing = models.ForeignKey(Listing, on_delete=models.CASCADE, related_name="applications_received")
    date_applied = models.DateTimeField(auto_now_add=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=PENDING)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['applicant', 'listing'], name='unique_application_per_listing'),
        ]

    def __str__(self):
        return f"{self.applicant.username} applied to {self.listing.title}"


class Review(models.Model):
    """
    A review left by one user about another.

    Review policy (enforced in gigs/views.py via gigs/reviews.py, and by the
    constraints below for rules that must hold under concurrent submissions):
      * Gig review: a musician reviews the band behind a listing where their
        application was accepted
        (reviewee = listing.band.user, listing set). One per reviewer and listing.
        (The constraint is per reviewer, reviewee and listing, so a band may also
        review each applicant of a gig, as the demo seed data does.)
      * Musician review: a band reviews a musician whose application to one of
        the band's listings it accepted (listing left empty). One per band and musician.
      * Rating is an integer from 1 to 5; the comment is required in the forms.
      * Nobody can review themselves.
    """
    reviewer = models.ForeignKey(User, on_delete=models.CASCADE, related_name="reviews_written")
    reviewee = models.ForeignKey(User, on_delete=models.CASCADE, related_name="reviews_received")
    listing = models.ForeignKey(Listing, on_delete=models.CASCADE, null=True, blank=True, related_name='reviews')
    rating = models.IntegerField(validators=[MinValueValidator(1), MaxValueValidator(5)])
    comment = models.TextField()

    class Meta:
        constraints = [
            models.CheckConstraint(
                check=models.Q(rating__gte=1, rating__lte=5), name='review_rating_between_1_and_5'),
            models.CheckConstraint(
                check=~models.Q(reviewer=models.F('reviewee')), name='review_not_self'),
            models.UniqueConstraint(
                fields=['reviewer', 'reviewee', 'listing'], condition=models.Q(listing__isnull=False),
                name='unique_review_per_reviewer_reviewee_listing'),
            models.UniqueConstraint(
                fields=['reviewer', 'reviewee'], condition=models.Q(listing__isnull=True),
                name='unique_direct_review_per_reviewer_reviewee'),
        ]

    def __str__(self):
        return f"Review by {self.reviewer.username} for {self.reviewee.username}"


class BandInterest(models.Model):
    band = models.ForeignKey(Band, on_delete=models.CASCADE)
    musician = models.ForeignKey(Musician, on_delete=models.CASCADE, related_name='received_interests')
    message = models.TextField(max_length=500)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.band.name} interested in {self.musician.user.username}"


# ==========================================
# MEDIA MODELS
# ==========================================

class MediaLink(models.Model):
    musician = models.ForeignKey(Musician, on_delete=models.CASCADE, related_name='media_links')
    url = models.URLField()

    def __str__(self):
        return self.url