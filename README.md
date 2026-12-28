# Find My Gig

[![CI](https://github.com/yehorm14/find-my-gig/actions/workflows/ci.yml/badge.svg)](https://github.com/yehorm14/find-my-gig/actions/workflows/ci.yml)
![Python 3.12](https://img.shields.io/badge/python-3.12-blue)
![Django 5.2](https://img.shields.io/badge/django-5.2-0C4B33)

A Django web app where bands post gigs and musicians find, apply for and review them.

![Gig listings page](docs/images/listings.png)

## Portfolio demo

**Live demo: [find-my-gig.onrender.com](https://find-my-gig.onrender.com)**. No sign-up: use **Try as musician** or **Try as band** in the banner. It runs in read-only demo mode with generated sample data, so nothing you do is saved. It is on Render's free plan, so the first visit after a quiet spell can take about a minute while it wakes up. Details: [docs/DEPLOY.md](docs/DEPLOY.md#read-only-portfolio-demo).

## Screenshots

| A gig on a phone | A band answers applicants |
| --- | --- |
| ![A gig on a phone](docs/images/gig-phone.png) | ![My gigs with applicants](docs/images/my-gigs.png) |

## Why it is useful

- Bands post open spots with instrument, location and deadline in one place.
- Musicians filter open gigs by instrument, city and urgency.
- Reviews on both sides build a track record for each profile.

## Features

- Musician and band accounts with sign-up, login and email password reset.
- Gig listings with instrument, city and urgency filters and a Google Map on each gig.
- Musicians apply, withdraw and bookmark gigs.
- Bands create and delete listings from a dashboard.
- Bands browse musicians and send reach-out messages to an inbox.
- Ratings (1 to 5) and comments between musicians and bands, tied to a gig.
- Editable profiles with picture, instruments and media links.

## How it works

- One Django app, `gigs`, rendering server-side templates with SQLite storage.
- JSON endpoints handle apply, bookmark, create listing and reach-out. Vanilla JS calls them with `fetch`.
- `Listing.save()` geocodes the location with the Google Geocoding API. Without keys, geocoding is skipped and maps show a placeholder.

## Tech stack

- Backend: Python, Django 5.2 LTS, SQLite, gunicorn, WhiteNoise
- Frontend: Django templates, one hand-written stylesheet, vanilla JavaScript, no build step
- APIs: Google Maps JavaScript and Geocoding (optional)
- Tooling: GitHub Actions (Python 3.12), Render

## Run locally

```bash
git clone https://github.com/yehorm14/find-my-gig && cd find-my-gig
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env        # then set DJANGO_SECRET_KEY, see docs/DEPLOY.md
python manage.py migrate
python population_script.py # optional demo data
python manage.py runserver
```

Open http://127.0.0.1:8000/. With `DEBUG=true` in `.env`, the demo logins are musician `musician_1` and band `band_user_1`, password `Password123!`. Configuration and deployment: [docs/DEPLOY.md](docs/DEPLOY.md).

The app is set up for deployment on Render (see `render.yaml`); [docs/DEPLOY.md](docs/DEPLOY.md) has the details.

## Tests

Tests: `python manage.py test` (needs `DJANGO_SECRET_KEY` set).

## Team and my role

Built by Team 1E for the University of Glasgow Web App Development course (January to March 2026). This is Yehor Mykhailov's maintained copy of the team repository.

Team: Yehor Mykhailov ([`yehorm14`](https://github.com/yehorm14)), Ross, Cruz, Akif Baig ([`AkifBaig01`](https://github.com/AkifBaig01)), Mackenzie Trafford ([`mushypea`](https://github.com/mushypea)).

Yehor was the main developer (91 of 184 commits on the original team history). What he built:

- About 75% of the surviving application lines (Python, JavaScript, CSS and templates) by `git blame`, including most of `views.py` and `urls.py`, the Google Maps geocoding, and the forms.
- The demo data script and most of the test suite (about 94% of surviving test lines).
- A refactor of the templates and logic, and later the environment-based configuration, CI and Render setup.

Teammates:

- Ross: JavaScript files, settings, and template updates (base, home, profile, login).
- Cruz: the initial models, the first population script and the model tests.
- Akif Baig: login, logout, sign-up and password reset, with the related URLs and forms.
- Mackenzie Trafford: the first base template, most of the original templates, and the CSS.

## Credits

Google Maps APIs, the fonts Anybody and Figtree (SIL Open Font License), demo pictures from picsum.photos.
