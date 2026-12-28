# Map

What exists, and where. Look here before writing something new: if a part already does the job, use it.

`devteam check` compares this page with the code. Every code file in `gigs`, `find_my_gig` and `static/find_my_gig/js` has to be here, and every `path#symbol` has to exist.

| Part | What it does | Code | Tests |
|---|---|---|---|
| Browse gigs | Home, gig list with filters, gig page. Past gigs are hidden | `gigs/views.py#gig_listings`, `gigs/views.py#gig_detail` | `gigs/tests/test_views.py`, `gigs/tests/test_listing_polish.py`, `gigs/tests/test_saved_state.py` |
| Gig filters | Which gigs the list shows, the count for each instrument, the cities to choose from, which gigs are open | `gigs/gig_filters.py#gigs_for_any_instrument`, `gigs/gig_filters.py#count_by_instrument`, `gigs/gig_filters.py#open_gigs` | `gigs/tests/test_gig_filters.py` |
| Apply, withdraw, bookmark | JSON actions on one gig. New ones use the `listing_action` wrapper | `gigs/views.py#listing_action`, `gigs/views.py#apply_gig`, `gigs/views.py#withdraw_gig`, `gigs/views.py#save_gig` | `gigs/tests/test_views.py` |
| Manage gigs | A band posts and deletes gigs, accepts and declines applicants | `gigs/views.py#create_gig_listing`, `gigs/views.py#delete_listing`, `gigs/views.py#_set_application_status` | `gigs/tests/test_views.py` |
| Dashboards | The signed-in pages for musicians and bands | `gigs/views.py#dashboard` | `gigs/tests/test_views.py` |
| Accounts | Sign-up, profile edit, account deletion. Login and password reset are Django's own views | `gigs/views.py#signup_choice`, `gigs/views.py#update_profile`, `gigs/views.py#delete_account` | `gigs/tests/test_auth_flows.py`, `gigs/tests/test_profile_update.py` |
| Reach-outs | A band messages a musician, who sees it in an inbox | `gigs/views.py#send_interest`, `gigs/views.py#my_inbox` | `gigs/tests/test_views.py` |
| JSON answers | One shape for every JSON success, failure and signed-out call | `gigs/views.py#json_success`, `gigs/views.py#json_error`, `gigs/views.py#json_login_required`, `gigs/views.py#parse_json_body` | `gigs/tests/test_views.py` |
| Public directory | Musician and band lists and profiles | `gigs/directory.py` | `gigs/tests/test_views.py` |
| Review rules | Who may review whom. Never decide that elsewhere | `gigs/reviews.py#gig_review_problem`, `gigs/reviews.py#musician_review_problem`, `gigs/reviews.py#ReviewForm` | `gigs/tests/test_reviews.py` |
| Input rules | Lengths and formats of everything a user types | `gigs/forms.py` | `gigs/tests/test_profile_update.py`, `gigs/tests/test_views.py` |
| Pagination | 20 rows a page, keeps the other query parameters | `gigs/pagination.py#paginate_list` | `gigs/tests/test_views.py` |
| Template context | Profile type and picture for every page | `gigs/context_processors.py` | `gigs/tests/test_views.py` |
| Data model | All tables and their constraints, and geocoding when a gig is saved | `gigs/models.py`, `gigs/migrations` | `gigs/tests/test_models.py`, `gigs/tests/test_geocoding.py`, `gigs/tests/test_map_coordinates.py` |
| Demo mode | Refuses every write on the public demo, and signs visitors in | `gigs/demo.py#ReadOnlyDemoMiddleware`, `gigs/demo.py#demo_start` | `gigs/tests/test_demo.py` |
| Admin and startup | Admin registrations, app start, the missing-email warning | `gigs/admin.py`, `gigs/apps.py`, `gigs/checks.py#email_configured` | `gigs/tests/test_email_settings.py` |
| Routes | Every address of the site | `gigs/urls.py`, `find_my_gig/urls.py` | `gigs/tests/test_urls.py` |
| Settings | Everything configurable, read from environment variables | `find_my_gig/settings.py`, `find_my_gig/wsgi.py`, `find_my_gig/asgi.py` | `gigs/tests/test_hardening.py`, `gigs/tests/test_email_settings.py` |
| Offline tests | The test runner that blocks the network | `find_my_gig/test_runner.py#OfflineDiscoverRunner`, `gigs/tests` | `gigs/tests/test_geocoding.py` |
| Sample data | 10 bands, 30 musicians, 30 gigs. Runs on every Render start. `--reset` deletes all users who are not superusers | `population_script.py#populate` | `gigs/tests/test_hardening.py` |
| Shared helpers | CSRF cookie, reading JSON answers, status messages, sending signed-out users to login. On every page | `static/find_my_gig/js/utils.js#readJson` | `gigs/tests/js/auth_redirect.test.js`, `gigs/tests/js/honest_messages.test.js` |
| Gig pages | Apply, withdraw, bookmark, reach out, maps | `static/find_my_gig/js/gigs.js` | `gigs/tests/js/honest_messages.test.js` |
| Dashboard pages | Profile, gigs, applicants, inbox | `static/find_my_gig/js/dashboard.js` | `gigs/tests/js/dashboard_profile.test.js` |
| Unsaved media links | Links added or removed before the profile is saved | `static/find_my_gig/js/media_state.js#createMediaState` | `gigs/tests/js/dashboard_profile.test.js` |
| Account forms | Checks on sign-up, login and reset forms before sending | `static/find_my_gig/js/auth.js` | |
| Navigation and filters | Menu, sign-out question, gig filters | `static/find_my_gig/js/navbar.js`, `static/find_my_gig/js/filter.js` | |

The browser code is plain scripts without a build step. Functions at the top level are shared between files, so names must be unique.

## Who may use whom

Routes use pages, pages use rules and forms, and those use the data model. Never the other way round. `lint-imports` enforces it, with the contracts in `pyproject.toml`. App code reads settings through `django.conf`, never from `find_my_gig`. The picture is in [Parts](diagrams/parts.md).
