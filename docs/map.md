# Map

What exists, and where. Look here before writing something new: if a part already does the job, use it.

`devteam check` compares this page with the code. Every code file in `gigs`, `find_my_gig` and `static/find_my_gig/js` has to be here, and every `path#symbol` has to exist.

| Part | What it does | Code | Tests |
|---|---|---|---|
| Browse gigs | Gig list with filters and the chosen gig, also the front page for visitors, and the page of one gig. Past gigs are hidden | `gigs/views.py#gig_listings`, `gigs/views.py#home`, `gigs/views.py#gig_detail` | `gigs/tests/test_views.py`, `gigs/tests/test_gigs_page.py`, `gigs/tests/test_listing_polish.py`, `gigs/tests/test_saved_state.py` |
| Gig filters | Which gigs the list shows, the count for each instrument, the cities to choose from, which gigs are open. The words of the list: heading, rows and closing dates | `gigs/gig_filters.py#gigs_for_any_instrument`, `gigs/gig_filters.py#count_by_instrument`, `gigs/gig_filters.py#open_gigs`, `gigs/gig_filters.py#describe_gigs`, `gigs/gig_filters.py#rows_for`, `gigs/gig_filters.py#describe_deadline` | `gigs/tests/test_gig_filters.py`, `gigs/tests/test_gigs_page.py` |
| Filtering without leaving the page | For the gigs, bands and musicians: loads the list for the chosen filters and the chosen item, and keeps the address in step. The newest choice wins. A script that changes something sends `details-changed` to load the page again | `static/find_my_gig/js/list_page.js` | `gigs/tests/js/gig_list.test.js`, `gigs/tests/js/gig_details.test.js`, `gigs/tests/js/directory.test.js` |
| Instrument slide | Drag, tap and swipe on the radio buttons, the glass drawn over them, and the drawings. The flat pictures in `images/instruments` are made from `art.js` | `static/find_my_gig/js/slide.js`, `static/find_my_gig/js/glass.js#Glass`, `static/find_my_gig/js/stage.js#stagePictures`, `static/find_my_gig/js/art.js#instrumentArt` | `gigs/tests/js/slide.test.js`, `gigs/tests/js/drawings.test.js` |
| Apply, withdraw, bookmark | JSON actions on one gig. New ones use the `listing_action` wrapper | `gigs/views.py#listing_action`, `gigs/views.py#apply_gig`, `gigs/views.py#withdraw_gig`, `gigs/views.py#save_gig` | `gigs/tests/test_views.py` |
| Post a gig | The page with the form, its rules, and the address that saves the gig. Venue and city are two fields, stored as one location | `gigs/views.py#create_gig`, `gigs/views.py#create_gig_listing`, `gigs/forms.py#ListingCreateForm`, `static/find_my_gig/js/post_gig.js` | `gigs/tests/test_post_gig.py`, `gigs/tests/js/post_gig.test.js` |
| Manage gigs | JSON actions with which a band deletes gigs, accepts and declines applicants | `gigs/views.py#delete_listing`, `gigs/views.py#_set_application_status` | `gigs/tests/test_views.py`, `gigs/tests/test_my_pages.py` |
| Dashboards | The start page of a musician or band, with what needs an answer or comes next on top. Says so when an account is neither | `gigs/views.py#dashboard`, `templates/gigs/_dashboard_section.html` | `gigs/tests/test_my_pages.py` |
| Applications, bookmarks, My gigs | Lists of gigs with details, all from `_my_gig_list.html`. The order of each list is in `gig_filters.py`. My gigs shows the applicants in `_own_gig_details.html` | `gigs/views.py#my_applications`, `gigs/views.py#my_bookmarks`, `gigs/views.py#my_listings`, `gigs/gig_filters.py#applied_gigs`, `gigs/gig_filters.py#saved_gigs`, `gigs/gig_filters.py#gigs_of` | `gigs/tests/test_my_pages.py` |
| Inbox, reach-outs and reviews | Whole messages and reviews in one list, 20 a page. `_message.html` is one message, `_review.html` one review, also on the profiles | `gigs/views.py#my_inbox`, `gigs/views.py#my_reach_outs`, `gigs/views.py#my_reviews` | `gigs/tests/test_my_pages.py` |
| Rows and facts of a gig | Every list of gigs uses `_gig_rows.html`. Set `is_own` for the rows of a band's own gigs. `_gig_facts.html` is the block Plays, Where, Apply by, Applied | `templates/gigs/_gig_rows.html`, `templates/gigs/_gig_facts.html` | `gigs/tests/test_my_pages.py`, `gigs/tests/test_gig_details.py` |
| Accounts | Sign-up. Login and password reset are Django's own views with our forms. After signing in nobody is sent to the login or logout address | `gigs/views.py#signup_choice`, `gigs/views.py#SignInView`, `gigs/forms.py#SignInForm`, `gigs/forms.py#NewPasswordForm` | `gigs/tests/test_account_pages.py`, `gigs/tests/test_auth_flows.py` |
| Reach-outs | A band sends a musician one message, who sees it in an inbox | `gigs/views.py#send_interest`, `gigs/views.py#my_inbox`, `static/find_my_gig/js/reach_out.js` | `gigs/tests/test_views.py`, `gigs/tests/test_directory.py`, `gigs/tests/js/reach_out.test.js` |
| JSON answers | One shape for every JSON success, failure and signed-out call | `gigs/views.py#json_success`, `gigs/views.py#json_error`, `gigs/views.py#json_login_required`, `gigs/views.py#parse_json_body` | `gigs/tests/test_views.py` |
| Public directory | Bands and musicians: the lists with the chosen profile, and the page of one profile. `_band_details` and `_musician_details` decide what each person sees and may press | `gigs/directory.py`, `templates/gigs/_band_details.html`, `templates/gigs/_musician_details.html`, `templates/gigs/_reviews.html` | `gigs/tests/test_directory.py`, `gigs/tests/test_views.py` |
| Panel and sheet | The place for the chosen gig or profile: beside the list or in a sheet. The full page of one and the inbox are kept up to date by `details_page.js` | `templates/gigs/_details_panel.html`, `static/find_my_gig/js/details_panel.js#createDetailsPanel`, `static/find_my_gig/js/details_page.js` | `gigs/tests/js/gig_details.test.js`, `gigs/tests/js/directory.test.js`, `gigs/tests/js/gig_page.test.js` |
| Sending a change | Posts from a button in the details, says what the server answered and has the page loaded again. Drops the second half of a double press. A button needs only attributes, see [Buttons that change something](#buttons-that-change-something) | `static/find_my_gig/js/changes.js#sendChange`, `static/find_my_gig/js/changes.js#askAndSend` | `gigs/tests/js/honest_messages.test.js`, `gigs/tests/js/reach_out.test.js` |
| Review form | The fields and errors of both review pages | `templates/gigs/_review_form.html` | `gigs/tests/test_gig_details.py`, `gigs/tests/test_directory.py` |
| Review rules | Who may review whom. Never decide that elsewhere | `gigs/reviews.py#gig_review_problem`, `gigs/reviews.py#musician_review_problem`, `gigs/reviews.py#ReviewForm` | `gigs/tests/test_reviews.py` |
| Input rules | Lengths and formats of everything a user types | `gigs/forms.py` | `gigs/tests/test_profile_update.py`, `gigs/tests/test_views.py` |
| Pagination | 20 rows a page, keeps the other query parameters. Finds the item that the address names | `gigs/pagination.py#paginate_list`, `gigs/pagination.py#chosen_item` | `gigs/tests/test_views.py` |
| Template context | Profile type and picture for every page, and the menu entries for each kind of user | `gigs/context_processors.py`, `gigs/context_processors.py#menu` | `gigs/tests/test_views.py`, `gigs/tests/test_layout.py` |
| Data model | All tables and their constraints, and geocoding when a gig is saved | `gigs/models.py`, `gigs/migrations` | `gigs/tests/test_models.py`, `gigs/tests/test_geocoding.py`, `gigs/tests/test_map_coordinates.py` |
| Demo mode | Refuses every write on the public demo, and signs visitors in | `gigs/demo.py#ReadOnlyDemoMiddleware`, `gigs/demo.py#demo_start` | `gigs/tests/test_demo.py` |
| Admin and startup | Admin registrations, app start, the missing-email warning | `gigs/admin.py`, `gigs/apps.py`, `gigs/checks.py#email_configured` | `gigs/tests/test_email_settings.py` |
| Routes | Every address of the site | `gigs/urls.py`, `find_my_gig/urls.py` | `gigs/tests/test_urls.py` |
| Settings | Everything configurable, read from environment variables | `find_my_gig/settings.py`, `find_my_gig/wsgi.py`, `find_my_gig/asgi.py` | `gigs/tests/test_hardening.py`, `gigs/tests/test_email_settings.py` |
| Offline tests | The test runner that blocks the network | `find_my_gig/test_runner.py#OfflineDiscoverRunner`, `gigs/tests` | `gigs/tests/test_geocoding.py` |
| Sample data | 10 bands, 30 musicians, 30 gigs. Runs on every Render start. `--reset` deletes all users who are not superusers | `population_script.py#populate` | `gigs/tests/test_hardening.py` |
| Shared helpers | CSRF cookie, reading JSON answers, status messages, sending signed-out users to login. On every page | `static/find_my_gig/js/utils.js#readJson` | `gigs/tests/js/auth_redirect.test.js`, `gigs/tests/js/honest_messages.test.js` |
| Gig pages | Apply, withdraw, bookmark, maps | `static/find_my_gig/js/gigs.js` | `gigs/tests/js/honest_messages.test.js`, `gigs/tests/js/gig_page.test.js` |
| Account forms | Checks on sign-up, login and reset forms before sending, and the show password box | `static/find_my_gig/js/auth.js` | `gigs/tests/js/fields.test.js` |
| Form fields | Label, hint and error of one field. Focus on the first wrong one. See [Form fields](#form-fields) | `templates/gigs/_field.html`, `gigs/forms.py#FormFieldMixin`, `static/find_my_gig/js/fields.js#showFieldErrors` | `gigs/tests/test_account_pages.py`, `gigs/tests/js/fields.test.js` |
| Way back after signing in | The login address that leads back to the page the person is on, for every "Sign in" link. Plain on the account pages, on a page that does not exist, and on the start page before anything is chosen. In the menu it is a `data-live` part, so it follows the filters of a list, and `pointSignInHere` in `list_page.js` keeps it in step with the open gig, band or musician | `gigs/context_processors.py#sign_in`, `static/find_my_gig/js/list_page.js#pointSignInHere` | `gigs/tests/test_account_pages.py`, `gigs/tests/test_gig_details.py`, `gigs/tests/test_directory.py`, `gigs/tests/js/gig_details.test.js`, `gigs/tests/js/directory.test.js` |
| Error pages | 404 in the new layout, answered by `page_not_found`. 500 is one plain file that needs no database, no context and no other file. The page for a refused form (CSRF) needs the stylesheet but no context | `gigs/views.py#page_not_found`, `templates/404.html`, `templates/500.html`, `templates/403_csrf.html` | `gigs/tests/test_account_pages.py` |
| New layout | Head band, side menu, demo banner, messages and footer of the redesign. See [The new layout](#the-new-layout) | `templates/gigs/layout.html`, `templates/gigs/_menu.html`, `static/find_my_gig/css/site.css`, `static/find_my_gig/js/menu.js` | `gigs/tests/test_layout.py`, `gigs/tests/js/menu.test.js` |
| Dialogs | Opens a `<dialog>` above the page, keeps Tab inside, returns focus. For the menu and for sheets | `static/find_my_gig/js/modal.js#createModal` | `gigs/tests/js/menu.test.js` |
| Going back | Loads a page again when the back or forward button leads to it, except a page that answers a form, because that would send the form twice. Also the `data-go-back` links | `static/find_my_gig/js/history.js` | `gigs/tests/js/menu.test.js` |
| Gig details | One template for the panel beside the list, the sheet and the full page. `_details_of` decides what each person sees and may press | `templates/gigs/_gig_details.html`, `gigs/views.py#_details_of` | `gigs/tests/test_gig_details.py`, `gigs/tests/js/gig_page.test.js` |
| Swapping parts of a page | Loads a page and takes over the parts marked `data-live`, keeping the focus and elements marked `data-keep` | `static/find_my_gig/js/live_parts.js#takeLiveParts`, `static/find_my_gig/js/live_parts.js#createPageLoader` | `gigs/tests/js/gig_list.test.js`, `gigs/tests/js/gig_page.test.js` |
| Words for failures | Turns the error code of a JSON answer into a sentence, and shows it in the open dialog or the page. Add new codes here | `static/find_my_gig/js/utils.js#failureMessage`, `static/find_my_gig/js/utils.js#showMessage` | `gigs/tests/js/honest_messages.test.js` |
| Sending a form once | A quick second press on a form marked `data-send-once` is dropped, a later one is explained. After 8 seconds the form can be sent again, for a person who stopped the next page. A script that sends a form itself calls `startSending` and `endSending` | `static/find_my_gig/js/send_once.js#startSending` | `gigs/tests/js/gig_page.test.js`, `gigs/tests/js/post_gig.test.js` |
| Your profile | One page for musicians and bands: the form, what others see, and deleting the account. See [Your profile](#your-profile) | `gigs/directory.py#my_profile`, `gigs/views.py#update_profile`, `gigs/views.py#delete_account`, `templates/gigs/my_profile.html`, `static/find_my_gig/js/profile.js` | `gigs/tests/test_my_profile.py`, `gigs/tests/test_profile_update.py`, `gigs/tests/js/profile.test.js` |
| Unsaved links | Links added or removed before the profile is saved | `static/find_my_gig/js/media_state.js#createMediaState` | `gigs/tests/js/profile.test.js` |
| What may be a link | Only http and https addresses. Use it wherever an address of a person is shown | `gigs/forms.py#is_web_link` | `gigs/tests/test_my_profile.py`, `gigs/tests/test_directory.py` |
| Picture upload | The limit of 5 MB and the check that a file is a picture | `gigs/forms.py#PictureField` | `gigs/tests/test_my_profile.py` |
| Navigation, old pages | Menu, sign-out question | `static/find_my_gig/js/navbar.js` | |

## The new layout

The redesign (#78) moves the pages one at a time from `templates/gigs/base.html` with Bootstrap and `style.css` to `templates/gigs/layout.html` with `site.css`. A page uses one or the other, never both. The gigs page, the page of one gig, the bands and musicians with their profiles, your own profile, both review forms, Post a gig, the read-only demo page, the account pages and the 404 page have moved. The reasons are in [ADR-007](decisions/ADR-007-own-layout-next-to-bootstrap.md).

To move a page, extend `gigs/layout.html` and fill these blocks:

- `title_block`: Page title, without the site name
- `heading`: The words in the green head band
- `head_extra`: Something beside the heading, such as a `.seg` switch
- `head`: Replaces the whole band. Bring your own `.brand-top` link and `h1`
- `body_block`: The page. Start with a `.wrap`
- `scripts_block`: Page scripts. `utils.js`, `modal.js`, `menu.js` and `history.js` are already loaded

The layout already shows Django's `messages` and has the `#status-message` element for `showStatusMessage`, so a page must not add its own. A dialog needs its own, a `.messages` with a `role="status"` and one element with an id inside, because the page behind it is not read aloud. `showMessage` finds the right one. An error stays until `clearStatusMessages` or the next message.

Classes in `site.css`:

- Page: `.wrap`, `.pad`, `.results`, `.h2`, `.link`, `.sr` (read aloud, not shown)
- Buttons and filters: `.btn` with `.line` or `.small`, `.chip` with `aria-pressed` or around a checkbox, `.select` around a `select` and its arrow, `.filters`
- Top of a page: `.head`, `.brand-top`, `.seg` with `aria-pressed` or `aria-current`, `.floor`, `.says`
- Lists: `.rows` (also `.small`), `.row` with `.row-main` and `.row-side`, `.urgent`, `aria-current` for the chosen row, `.pagination`, `.empty`
- Gigs page only: `.stage`, `.wall`, `.slide`, `.tag`, `.lens`. The stage has `.no-gl` while it shows the flat pictures
- List and details: `.split`, `.side`, `.detail`, `.by`, `.desc`, `.acts`, `.note`, `.revs`, `.stars`
- Dialogs: `dialog.sheet` with a `.close[data-close]` button, opened with `createModal(dialog).open(button)`
- Forms: `.form`, `.full`, `.field`, `.select.box`, `.check`, `.hint`, `.err` with `aria-invalid` on the field

To add a list with details like these, give its `.split` the attributes `data-list-of` and `data-address`, include `_details_panel.html`, and load `live_parts.js`, `details_panel.js`, `list_page.js` and `changes.js`. The kind in `data-list-of` starts the ids: `band-details`, `bands-list`. The article of the details and every row carry `data-item-id`, and `says` is the element that takes the focus when a row is gone.

Classes for bands and musicians: `.people` around the list, `.face`, `.media`, `.none` for words in place of something missing, `.reach`.

Without JavaScript, `.needs-script` is shown and `.with-script` is hidden.

Classes for the signed-in pages: `.mine` on the `.wrap` of a page, `.sections` and `.pages` on a dashboard, `.applicants`, `.letters` for whole messages.

## Buttons that change something

Put the button inside a `.detail` that has `data-item-id` or is inside one, give it an id of its own, and load `changes.js` with `live_parts.js` and `list_page.js` or `details_page.js`:

- `data-url`: where to post
- `data-done`: what to say when the server confirmed it
- `data-question`: asked first. Name what is deleted and what goes with it
- `data-removes`: the button deletes the item that is open in the details
- `data-one-change`: on an element around buttons that change the same thing, such as Accept and Decline

## Form fields

For any form in the new layout:

- Put `FormFieldMixin` first in the bases of the Django form. `labels`, `hints` and `required_messages` hold the words by field name
- Show a field with `{% include 'gigs/_field.html' with field=form.email %}`. The hint and the error are read aloud with the field, because Django connects them through `aria-describedby`. In a form with two columns wrap it in a `.full` to use both
- Write `novalidate` on the form, so that the browser does not put its own bubbles in front of our messages. The server checks everything again and works without JavaScript
- `_field.html` also shows a select with its arrow, a date and a checkbox
- Load `fields.js` on the page. `showFieldErrors(form, {name: message})` shows messages from a JSON answer, `emptyFieldMessages(form)` finds required fields left empty, `showRefusal(form, answer)` shows a failure answer next to its fields or as a sentence
- `.form.one` is a form with one narrow column, `.choices` a row of radio buttons

## Your profile

- `my_profile` is in `directory.py`, because the page includes the same details as the public profile. A page may not import another one
- `_band_details`, `_musician_details` and `_reviews` tell the owner what goes in an empty part and where to start. `is_own_page` leaves out "This is your profile."
- Classes: `.own` around the page, `.picture` for a preview beside a file field, `.own-links`
- The delete button asks `data-question`, posts to `data-url` and opens `data-next`

## Browser scripts

The browser code is plain scripts without a build step. Functions at the top level are shared between files, so names must be unique.

## Who may use whom

Routes use pages, pages use rules and forms, and those use the data model. Never the other way round. `lint-imports` enforces it, with the contracts in `pyproject.toml`. App code reads settings through `django.conf`, never from `find_my_gig`. The picture is in [Parts](diagrams/parts.md).
