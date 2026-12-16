"""
Seed the database with demo data: 10 bands, 30 musicians, listings,
applications and reviews. Profile pictures are downloaded from picsum.photos
(skipped if offline).

Run after `python manage.py migrate`:

    python population_script.py            # seeds only if no non-admin users exist
    python population_script.py --reset    # deletes all non-admin users first

With DEBUG=true (local development) two seeded accounts can log in:
band_user_1 and musician_1, both with the password 'Password123!'. With DEBUG
off (any deploy), every seeded account gets an unusable password, so nobody can
sign in with the published password; the read-only demo (DEMO_MODE=true) signs
visitors in without a password. Seeded emails use the reserved example.com
domain. Demo use only.

Set SEED_SKIP_IMAGES=true to skip the picture downloads. The random seed is
fixed, so the dataset is the same on every run.
"""
import argparse
import os
import random
import shutil
from datetime import timedelta

import requests
from django.utils import timezone

# 1. SET UP THE DJANGO ENVIRONMENT FIRST
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'find_my_gig.settings')
import django

django.setup()

# 2. NOW IMPORT DJANGO UTILS AND MODELS
from django.conf import settings
from django.contrib.auth.models import User
from django.core.files.base import ContentFile

from gigs.models import Application, Band, Listing, MediaLink, Musician, Review

# ==========================================
# 1. HELPER DATA & FUNCTIONS
# ==========================================
DEMO_USERNAMES = {"band_user_1", "musician_1"}
DEMO_PASSWORD = "Password123!"

INSTRUMENTS = ['Guitar', 'Bass', 'Drums', 'Vocals', 'Keys/Synth', 'Other']

UK_VENUES = [
    {"name": "King Tut's Wah Wah Hut", "city": "Glasgow", "lat": 55.8629, "lng": -4.2652},
    {"name": "Barrowland Ballroom", "city": "Glasgow", "lat": 55.8546, "lng": -4.2396},
    {"name": "SWG3", "city": "Glasgow", "lat": 55.8645, "lng": -4.2995},
    {"name": "Sneaky Pete's", "city": "Edinburgh", "lat": 55.9488, "lng": -3.1895},
    {"name": "The Liquid Room", "city": "Edinburgh", "lat": 55.9482, "lng": -3.1932},
    {"name": "Albert Hall", "city": "Manchester", "lat": 53.4785, "lng": -2.2492},
    {"name": "The Deaf Institute", "city": "Manchester", "lat": 53.4704, "lng": -2.2366},
    {"name": "YES", "city": "Manchester", "lat": 53.4716, "lng": -2.2372},
    {"name": "The Roundhouse", "city": "London", "lat": 51.5430, "lng": -0.1492},
    {"name": "O2 Academy Brixton", "city": "London", "lat": 51.4650, "lng": -0.1150},
    {"name": "KOKO", "city": "London", "lat": 51.5348, "lng": -0.1384},
    {"name": "The Underworld", "city": "London", "lat": 51.5388, "lng": -0.1424},
    {"name": "Brudenell Social Club", "city": "Leeds", "lat": 53.8116, "lng": -1.5721},
    {"name": "Thekla (Boat Venue)", "city": "Bristol", "lat": 51.4485, "lng": -2.5925},
    {"name": "The Fleece", "city": "Bristol", "lat": 51.4526, "lng": -2.5901},
    {"name": "The Sunflower Lounge", "city": "Birmingham", "lat": 52.4770, "lng": -1.8988},
    {"name": "The Cavern Club", "city": "Liverpool", "lat": 53.4065, "lng": -2.9876},
    {"name": "The Cluny", "city": "Newcastle", "lat": 54.9723, "lng": -1.5838},
    {"name": "The Leadmill", "city": "Sheffield", "lat": 53.3766, "lng": -1.4641},
    {"name": "Rock City", "city": "Nottingham", "lat": 52.9554, "lng": -1.1528},
    {"name": "The Limelight", "city": "Belfast", "lat": 54.5936, "lng": -5.9261},
    {"name": "Clwb Ifor Bach", "city": "Cardiff", "lat": 51.4807, "lng": -3.1812}
]

BAND_NAMES = [
    "The Midnight Howlers", "Crimson Riot", "Neon Syndicate", "The Jazz Cats", 
    "Glasgow Symphony", "Echoes of Eden", "Velvet Thunder", "Rusty Strings", 
    "The Underground", "Sonic Boom"
]

BAND_BIOS = [
    "We are a high-energy alt-rock outfit blending 90s grunge with modern indie sensibilities. Known for our chaotic live shows and tight rhythm section, we're currently recording our second EP.",
    "A 5-piece funk and soul collective playing exclusively vintage gear. We do mostly weddings and corporate gigs, meaning the pay is great but the standards are exceptionally high.",
    "Formed in a damp university basement last year, we play loud, fast punk rock. We don't care about perfect technique; we just want aggressive energy and people who can jump around on stage.",
    "An experimental synth-pop duo heavily influenced by Depeche Mode. We rely heavily on backing tracks and MIDI triggers, so timing to a click track is absolutely essential.",
    "We are a gigging blues-rock trio. Think Stevie Ray Vaughan meets The Black Keys. We gig 2-3 times a month locally and are looking to expand our sound for an upcoming summer festival run.",
    "Traditional folk and acoustic group. We feature fiddles, mandolins, and acoustic guitars. Our vibe is very laid back, focusing on rich vocal harmonies and storytelling.",
    "A working cover band playing all the hits from the 70s to today. We treat this like a business: show up on time, know your parts, get paid. We play every weekend without fail.",
    "Heavy metal/metalcore band with heavy breakdowns and melodic choruses. We practice twice a week and are booking a 10-day UK tour for next spring. Dedication is our number one requirement.",
    "An instrumental post-rock band focusing on atmospheric soundscapes and heavy crescendos. Our songs are 10 minutes long and require a lot of dynamic control and effects pedals.",
    "A modern country and Americana band. We write original music but throw in some Johnny Cash and Dolly Parton to keep the bar crowds happy. Looking for musicians who know how to serve the song."
]

MUSICIAN_BIOS = [
    "Classically trained but raised on classic rock. I've got 10 years of live gigging experience, pro gear, and my own transport. Looking for serious, paid projects only.",
    "Self-taught and strictly play by ear. I might not know the music theory behind it, but I can groove in the pocket better than anyone. Influences include Vulfpeck and RHCP.",
    "I'm a music student at the local conservatory looking to branch out from jazz and classical. My sight-reading is flawless and I can learn a 20-song setlist in a weekend.",
    "Total gear nerd here. I have a massive pedalboard and love creating weird, ambient soundscapes. I'm not looking to play 12-bar blues; I want to join an indie/shoegaze project.",
    "Frontman with 5 years of experience commanding a crowd. I can hit the high notes, but more importantly, I know how to hype up an audience. I come with my own in-ear monitors.",
    "Just moved to the area and looking to jam! I've been playing in bedroom projects for a few years and finally want to get on stage. Easy going, quick learner, and no ego.",
    "Session musician available for studio work and live fill-ins. I charge reasonable rates, show up perfectly prepared, and don't drink on the job. Let me know what you need.",
    "I play aggressive, fast, and loud. If your band plays doom metal, thrash, or hardcore, I'm your person. I hit hard and have the calluses to prove it.",
    "Acoustic player primarily, specializing in fingerstyle and folk. I have a great home recording setup so I'm very open to remote collaboration and writing sessions.",
    "Rhythm is my life. I play strictly to a click track and lock in perfectly with the bass. I have a full DW kit and my own transportation. Looking for an established gigging band."
]

# Each post keeps title, instrument and description consistent with each other.
GIG_POSTS = [
    {"title": "Lead guitarist for headline show", "instrument": "Guitar",
     "description": "Our lead player is recovering from a wrist injury and we need cover for a headline show. We play modern indie and classic rock. Paid gig (£150). The set includes 10 songs."},
    {"title": "Wedding band needs a vocalist", "instrument": "Vocals",
     "description": "We are a working wedding band looking to replace a departing singer. You must have pro gear, formal stage wear, and reliable transport. We gig 40+ weekends a year. Serious inquiries only."},
    {"title": "Drummer for 2-week UK tour", "instrument": "Drums",
     "description": "Looking for someone to complete our lineup for a 2-week UK tour supporting a major national act. All travel and accommodation paid for, plus a nightly per diem. Must have a valid passport."},
    {"title": "Bassist for new pop-punk project", "instrument": "Bass",
     "description": "Starting a brand new original project in the vein of Paramore and Fall Out Boy. We have a rehearsal space locked down and 5 demos fully written. Just need the right bassist to bring them to life."},
    {"title": "Session keys player for studio booking", "instrument": "Keys/Synth",
     "description": "Need a session keys player for a two-day studio booking. We will send you the scratch tracks and sheet music in advance. Standard MU rates apply. Send links to previous studio work."},
    {"title": "Acoustic guitarist for pub trio", "instrument": "Guitar",
     "description": "Laid back acoustic duo looking to become a trio. We play quiet corner pubs on Sunday afternoons. The money isn't great but the beer is free and the vibes are excellent."},
    {"title": "Bassist for corporate function", "instrument": "Bass",
     "description": "Looking for a hired gun bassist for a corporate function. It's a 3-hour set of standard Top 40 covers. £200 for the night. You must be able to dress sharply and act professionally."},
    {"title": "Studio drummer for upcoming recording", "instrument": "Drums",
     "description": "We have an upcoming studio session and our current drummer is unavailable. We need someone who can learn fast, write their own parts on the fly, and handle the pressure of tracking to a click."},
    {"title": "Harsh vocalist for metal project", "instrument": "Vocals",
     "description": "Looking for a permanent harsh vocalist for our metal project. Must have a sustainable technique and real stage presence. We practice every Tuesday and Thursday without fail."},
    {"title": "Synth player for jazz/funk fusion band", "instrument": "Keys/Synth",
     "description": "Experimental jazz/funk fusion band looking for a synth player. You must be comfortable with odd time signatures, extended improvisation, and reading complex charts."},
]

def download_image(seed_text, size=300):
    """Downloads a unique random image based on a text seed, utilizing User-Agent to prevent 403s.
    Set SEED_SKIP_IMAGES=true to skip downloads (fast, offline-safe cold starts)."""
    if os.environ.get('SEED_SKIP_IMAGES', '').strip().lower() in ('1', 'true', 'yes', 'on'):
        return None
    url = f"https://picsum.photos/seed/{seed_text}/{size}/{size}"
    headers = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'}
    
    try:
        response = requests.get(url, headers=headers, timeout=5)
        response.raise_for_status()
        return ContentFile(response.content)
    except requests.exceptions.RequestException as e:
        print(f"  [!] Warning: Could not download image for {seed_text}. Error: {e}")
        return None

def clear_data():
    """Clears existing users to prevent duplicates, but safely keeps Superusers (Admins)."""
    print("Clearing old data (preserving Admin accounts)...")
    User.objects.filter(is_superuser=False).delete()
    print("Database cleared.\n")

def clear_media():
    """Wipes the files inside profile_images without deleting the locked folder itself."""
    print("Clearing old profile images...")
    media_dir = os.path.join(settings.MEDIA_ROOT, 'profile_images')
    if os.path.exists(media_dir):
        for filename in os.listdir(media_dir):
            file_path = os.path.join(media_dir, filename)
            try:
                if os.path.isfile(file_path) or os.path.islink(file_path):
                    os.unlink(file_path)
                elif os.path.isdir(file_path):
                    shutil.rmtree(file_path)
            except Exception:
                pass
    else:
        os.makedirs(media_dir, exist_ok=True)
    print("Media cleared.\n")


# ==========================================
# 2. POPULATION SCRIPT
# ==========================================
def seeded_password_for(username):
    """The published demo password, only for local development (DEBUG=true)."""
    if settings.DEBUG and username in DEMO_USERNAMES:
        return DEMO_PASSWORD
    return None


def set_seeded_password(user):
    password = seeded_password_for(user.username)
    if password:
        user.set_password(password)
    else:
        user.set_unusable_password()


def lock_published_demo_passwords():
    """Outside DEBUG, a database seeded by an older version must not keep the published password."""
    if settings.DEBUG:
        return
    for user in User.objects.filter(username__in=DEMO_USERNAMES):
        if user.has_usable_password():
            user.set_unusable_password()
            user.save(update_fields=["password"])


def populate(reset=False):
    # Fixed seed so every deploy / cold start produces the same demo dataset.
    random.seed(20260101)
    if User.objects.filter(is_superuser=False).exists() and not reset:
        print("Database already has users; skipping. Use --reset to wipe them and reseed.")
        lock_published_demo_passwords()
        return

    clear_data()
    clear_media()
    
    bands_list = []
    musicians_list = []
    listings_list = []
    
    # --- CREATE 10 BANDS ---
    print("Creating 10 Bands (Downloading unique images...)")
    for i in range(10):
        username = f"band_user_{i+1}"
        band_name = BAND_NAMES[i]
        home_base = random.choice(UK_VENUES)
        
        user = User.objects.create_user(username=username, email=f"{username}@example.com")
        set_seeded_password(user)
        user.first_name = "Band"
        user.last_name = f"Manager {i+1}"
        user.save()
        
        band = Band.objects.create(
            user=user,
            name=band_name,
            bio=random.choice(BAND_BIOS),
            location=home_base['city'],
        )
        
        image_file = download_image(f"band_unique_seed_{i}")
        if image_file:
            band.profile_picture.save(f"band_{i}.jpg", image_file)
            
        bands_list.append(band)
        print(f"  - Created Band: {band.name} (from {band.location})")

    print("\n")


    # --- CREATE 30 MUSICIANS ---
    print("Creating 30 Musicians (Downloading unique images...)")
    for i in range(30):
        username = f"musician_{i+1}"
        
        user = User.objects.create_user(username=username, email=f"{username}@example.com")
        set_seeded_password(user)
        user.first_name = "Talent"
        user.last_name = f"Num{i+1}"
        user.save()
        
        musician = Musician.objects.create(
            user=user,
            bio=random.choice(MUSICIAN_BIOS),
            age=random.randint(18, 55),
            instruments=random.choice(INSTRUMENTS),
            location=random.choice(UK_VENUES)['city']
        )
        
        MediaLink.objects.create(musician=musician, url="https://www.youtube.com/watch?v=dQw4w9WgXcQ")
        
        image_file = download_image(f"musician_unique_seed_{i}")
        if image_file:
            musician.profile_picture.save(f"musician_{i}.jpg", image_file)
            
        musicians_list.append(musician)
        print(f"  - Created Musician: @{user.username} ({musician.instruments} from {musician.location})")

    print("\n")


    # --- CREATE 30 GIG LISTINGS ---
    print("Creating 30 Gig Listings...")
    for i in range(30):
        owning_band = random.choice(bands_list)
        future_date = timezone.localdate() + timedelta(days=random.randint(1, 60))
        venue = random.choice(UK_VENUES)
        post = random.choice(GIG_POSTS)
        
        listing = Listing.objects.create(
            band=owning_band,
            title=post['title'],
            req_instruments=post['instrument'],
            deadline=future_date,
            description=post['description'],
            location=f"{venue['name']}, {venue['city']}",
            is_urgent=random.choice([True, False, False]),
            latitude=venue['lat'],
            longitude=venue['lng']
        )
        listings_list.append(listing)
        print(f"  - Created Gig: '{listing.title}' at {venue['name']}")

    print("\n")


    # --- CREATE APPLICATIONS & REVIEWS ---
    print("Generating Applications and Reviews...")
    for listing in listings_list:
        # Pick 1 to 3 random musicians to apply for each gig
        applicants = random.sample(musicians_list, random.randint(1, 3))
        
        for index, applicant in enumerate(applicants):
            # The first applicant of every gig is accepted so each listing has
            # an accepted musician; the rest are a mix of statuses.
            status = Application.ACCEPTED if index == 0 else random.choice(
                [Application.ACCEPTED, Application.PENDING, Application.DECLINED])
            Application.objects.create(applicant=applicant.user, listing=listing, status=status)

            # Reviews in both directions require an Accepted application.
            if status != Application.ACCEPTED:
                continue

            # 50% chance the Musician reviewed the Band (with the Listing ID)
            if random.choice([True, False]):
                Review.objects.create(
                    reviewer=applicant.user,
                    reviewee=listing.band.user,
                    listing=listing, 
                    rating=random.randint(3, 5),
                    comment="Great communication and a really solid audition process."
                )
                
            # 50% chance the Band reviewed the Musician (with the Listing ID)
            if random.choice([True, False]):
                Review.objects.create(
                    reviewer=listing.band.user,
                    reviewee=applicant.user,
                    listing=listing, 
                    rating=random.randint(3, 5),
                    comment="Showed up on time, knew the material, and had a great attitude."
                )
    print("  - Applications and Reviews generated successfully.")

    print("\nPOPULATION COMPLETE! ")
    if settings.DEBUG:
        print("Demo logins: band_user_1 or musician_1, password: Password123!")
    else:
        print("Seeded accounts have no usable password (DEBUG is off).")

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Seed the database with demo data.')
    parser.add_argument('--reset', action='store_true', help='delete existing non-admin users and reseed')
    populate(reset=parser.parse_args().reset)