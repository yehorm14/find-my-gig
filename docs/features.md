# Features

What a person can do, and how to see it work. A verifier follows this page word for word.

## Run the app

- Install: `uv venv --allow-existing --python 3.12 .venv && uv pip install --python .venv/bin/python -r requirements.txt -r requirements-dev.txt`
- Fresh data: `rm -f db.sqlite3`, only in a task worktree, never in the owner's checkout
- Start: `export DJANGO_SECRET_KEY=dev-team-test-only DEBUG=true SEED_SKIP_IMAGES=true PYTHONUNBUFFERED=1; .venv/bin/python manage.py migrate && .venv/bin/python population_script.py && .venv/bin/python manage.py runserver --noreload 127.0.0.1:8000`
- Ready when: the output shows `Starting development server at http://127.0.0.1:8000/`
- Stop: Ctrl-C, or `kill` with the id of the process you started. The address then refuses connections
- Test data: 10 bands, 30 musicians and 30 gigs. `musician_1` and `band_user_1` sign in with the published sample password in the [README](../README.md#run-locally). `band_user_1` owns gig 7, "Bassist for corporate function". `musician_1` has not applied to it

The sample gigs close 1 to 60 days after the data was made.

## What it does

### Sign up

- Open: http://127.0.0.1:8000/signup/
- Do: choose Musician or Band or venue, fill in the form and press Create account. A band also needs a name, and the field for it only shows for a band
- Expect: you are signed in and see your own profile page
- Also try: a username that is taken, and a band without a name. Both show a message under the field, move focus to it and make no account. What you typed stays, except the passwords. It works the same with JavaScript switched off. A double press on Create account, which makes one account and signs you in
- Code: `gigs/views.py#signup_choice`, `gigs/forms.py#UserSignUpForm`
- Diagram: [Sign-up](diagrams/signup.md)

### Sign in

- Open: http://127.0.0.1:8000/musicians/ , press the round button with three dots and then Sign in
- Do: sign in as `musician_1`
- Expect: the musicians page again, now signed in
- Also try: the gigs page with a few filters, which is the same after signing in from its menu. A band or musician that is open beside the list or in the sheet, which is open again after signing in. A profile page such as http://127.0.0.1:8000/musicians/2/ as `band_user_1`, which then has the Reach out button. A wrong password, which shows a message under the password and keeps the username. `/login/?next=https://example.com/`, which leads to the dashboard and never to the other site. Show password, which needs JavaScript. Press Sign in and stop the page before the next one opens: after 8 seconds the button works again, and a press before that says that the form is still being sent. The same goes for sign-up and both password forms
- Code: `gigs/forms.py#SignInForm`, `gigs/context_processors.py#sign_in`
- Diagram: [Sign in](diagrams/sign-in.md)

### Choose a new password

- Open: http://127.0.0.1:8000/login/ and press Forgot your password?
- Do: send the email address of an account you made with Sign up. The email appears in the output of the server. Open the link in it and choose a new password
- Expect: "Password changed", and the new password signs you in
- Also try: the same link again, which says "This link no longer works". An address without an account, which gets the same answer and no email
- Code: `gigs/forms.py#ForgottenPasswordForm`, `gigs/forms.py#NewPasswordForm`, `gigs/urls.py`
- Diagram: none, because the steps are Django's own

### See the error pages

With `DEBUG=true` Django shows its own error pages instead. Stop the server and start it with `.venv/bin/python manage.py collectstatic --noinput && DEBUG=false SECURE_SSL=false ALLOWED_HOSTS=127.0.0.1 .venv/bin/python manage.py runserver --noreload 127.0.0.1:8000`.

- Open: http://127.0.0.1:8000/no-such-page/
- Do: press See all gigs
- Expect: "Page not found" with the menu, then the gig list. Sign in in that menu leads to the dashboard, not back to the missing page
- Also try: move `db.sqlite3` away and open http://127.0.0.1:8000/gigs/ . It says "Something went wrong" with status 500. Move the file back afterwards
- Also try: open the login page in two tabs, sign in in the first and then in the second. The second says "This page is out of date" with status 403, and saves nothing
- Code: `templates/404.html`, `templates/500.html`, `templates/403_csrf.html`
- Diagram: none, because each is one page

### Find a gig

- Open: http://127.0.0.1:8000/ signed out. Signed in, open http://127.0.0.1:8000/gigs/
- Do: drag the glass to Drums, or tap the drum kit, swipe the stage, or press Tab until the glass has a ring and then the right arrow key
- Expect: the list, the heading ("6 gigs need a drummer") and the address change without a new page. The soonest deadline comes first
- Also try: a city, Urgent and Show past gigs, which combine and change the numbers on the slide. With Show past gigs the heading reads "gigs for a drummer, past ones included". Reload, open the address in another browser, or open a gig and go back: the filters are kept. Other with Urgent shows an empty list with Show all gigs. Signed in as `musician_1`, Yours shows gigs applied to or bookmarked. On a phone, a thumb that starts on the glass and moves up scrolls the page. With more contrast or less transparency switched on in the device settings, the glass is solid white with dark words. With JavaScript switched off, choose and press Show gigs. `?date=nonsense` in the address is ignored
- Code: `gigs/views.py#gig_listings`, `gigs/gig_filters.py`, `static/find_my_gig/js/list_page.js`, `static/find_my_gig/js/slide.js`
- Diagram: [Filter the gig list](diagrams/filter-gigs.md)

### Open a gig

- Open: http://127.0.0.1:8000/gigs/ in a window at least 960 px wide, then again in one narrower than that
- Do: press a row
- Expect: in the wide window the row is marked and the gig is shown on the right, where the first gig was before. In the narrow one the gig comes up from the bottom as a sheet. The address gets `gig=` and the number of the gig
- Also try: reload, which shows the same gig. In the narrow window close the sheet with Escape, the round button, a press beside it and the back button: the list keeps its filters and its place, and the focus is on the row again. Open a row in a new tab, or with JavaScript switched off: it is a full page with everything on it. Change a filter while a gig is open: the gig stays if the list still has it, otherwise the first gig is shown. Make the window narrower than 960 px while a gig is chosen: it moves to the sheet. Close that sheet, then make the window wide and narrow again: the sheet stays closed until you press a row. Stop the app and press a row: "Could not load this gig. Please try again.", and the gig from before stays. With the keyboard, Enter on a row in the wide window moves to the details, and Escape returns to the row
- Map: when `GOOGLE_MAPS_FRONTEND_KEY` is set and the gig has coordinates, the panel and the sheet have a Show map button. Nothing is loaded from Google before it is pressed. The map stays after Apply or Save, and another gig has the button again. The full page shows the map by itself. Without a key or coordinates there is no button and no box
- Code: `gigs/views.py#gig_listings`, `gigs/views.py#gig_detail`, `static/find_my_gig/js/list_page.js`, `static/find_my_gig/js/details_panel.js`
- Diagram: [Open a gig from the list](diagrams/gig-details.md)

### Apply for a gig, and bookmark it

- Open: http://127.0.0.1:8000/gigs/7/ signed in as `musician_1`. The same buttons are on http://127.0.0.1:8000/gigs/?gig=7, beside the list and in the sheet
- Do: press Apply, then Save
- Expect: "Application submitted!" and "Gig saved!". The buttons become Withdraw application and Saved, and Applied counts you, such as "You and 2 others". On the list the row says Applied. All of it is the same after a reload
- Also try: Withdraw application, which asks first, and Saved, which removes the bookmark. Signed out, Apply and Save lead to the login page and back to this gig. A band sees neither button, and the server refuses it with 403. Apply in one tab and then in another: "You have already applied for this gig." Press Apply or Save twice in quick succession: only the first press counts. Press Apply on a gig that was deleted meanwhile: "This gig is no longer there.", and the focus is not on a button of the gig that is shown instead
- Code: `gigs/views.py#apply_gig`, `gigs/views.py#save_gig`, `static/find_my_gig/js/gigs.js`
- Diagram: [Apply](diagrams/apply.md)

### Start from the dashboard

- Open: http://127.0.0.1:8000/dashboard/ signed in as `band_user_1`, then as `musician_1`
- Do: read it from the top and press a row
- Expect: a band sees the gigs with applicants waiting first, then its other open gigs. A musician sees the answers for gigs that are still open, accepted ones first, then messages, then the applications without an answer. The other pages are under Your pages with their numbers. A row of a band opens the gig on My gigs, a row of a musician opens the gig
- Also try: an account without a profile, such as one made with `manage.py createsuperuser`: "This account is neither a musician nor a band" and a link to the gigs, at http://127.0.0.1:8000/ too
- Code: `gigs/views.py#dashboard`
- Diagram: none, because it is one page without steps

### Follow your applications and bookmarks

- Open: http://127.0.0.1:8000/dashboard/my-applications/ and http://127.0.0.1:8000/dashboard/my-bookmarks/ signed in as `musician_1`
- Do: press a row, then Withdraw application. On the bookmarks press Saved
- Expect: the rows say Accepted, Pending or Declined, and the details say it in words. Open gigs come first, past ones last. Withdraw asks "Withdraw your application for ...?" and Cancel changes nothing. After yes the row is gone, also after a reload, and the gig stays open with Apply. Saved removes the row without a question, and Save in the same place brings it back
- Also try: close the sheet right after Withdraw in a narrow window and make the window wide: the same gig is shown. With `GOOGLE_MAPS_FRONTEND_KEY` set, nothing is loaded from Google before Show map is pressed. Stop the app and press Withdraw: a sentence says that the site could not be reached. A band that opens these addresses gets its dashboard
- Code: `gigs/views.py#my_applications`, `gigs/views.py#my_bookmarks`, `gigs/gig_filters.py#applied_gigs`
- Diagram: [Apply](diagrams/apply.md)

### Accept or decline a musician

- Open: http://127.0.0.1:8000/dashboard/my-listings/?gig=7 signed in as `band_user_1`, after `musician_1` applied to gig 7
- Do: press Accept next to `musician_1`, then Decline
- Expect: "You accepted musician_1." and Accepted next to the name, then the same for Declined. The button of the given answer is off. The row of the gig counts who is still waiting, and gigs with someone waiting come first. All of it stays after a reload
- Also try: press Accept twice quickly: it counts once, and the next person is still Pending. Answer in one tab and then in another: each shows the last answer afterwards. Withdraw as `musician_1` and press Accept in a page that is still open: "This is no longer there. It may have been removed." Another band calling the same address gets 404 and nothing changes
- Code: `gigs/views.py#accept_application`, `gigs/views.py#decline_application`, `static/find_my_gig/js/changes.js`
- Diagram: [Accept or decline](diagrams/accept.md)

### Delete a gig

- Open: http://127.0.0.1:8000/dashboard/my-listings/ signed in as `band_user_1`
- Do: open a gig, press Delete gig at the end of its details and confirm
- Expect: the question names the gig and says how many applications and reviews are deleted with it. Then "Gig deleted.", the row is gone and the first gig is shown, or the sheet is closed
- Also try: Cancel and Escape, which change nothing. `?gig=` with the gig of another band says "This gig is no longer there."
- Code: `gigs/views.py#my_listings`, `gigs/views.py#delete_listing`
- Diagram: [Delete a gig or a message](diagrams/delete.md)

### Read and delete messages

- Open: http://127.0.0.1:8000/dashboard/inbox/ signed in as `musician_1`, after `band_user_1` [reached out](#reach-out-to-a-musician)
- Do: press Delete below the message and confirm
- Expect: the question names the band. Then "Message deleted." and the message is gone. A band reads what it sent at http://127.0.0.1:8000/dashboard/my-reach-outs/ , newest first, without a button to delete it. A message that the musician deleted is gone there too
- Also try: Cancel, which changes nothing. More than 20 messages: the page stays the same one after a delete
- Code: `gigs/views.py#my_inbox`, `gigs/views.py#delete_interest`, `gigs/views.py#my_reach_outs`
- Diagram: [Delete a gig or a message](diagrams/delete.md)

### Read your reviews

- Open: http://127.0.0.1:8000/dashboard/my-reviews/ signed in as `musician_1` or `band_user_1`
- Do: press Written by you in the switch at the top
- Expect: first the reviews about you, then the ones you wrote, each with stars, words such as "4 out of 5", the other person and the gig
- Also try: a new account. It says what will be there and links to where to start
- Code: `gigs/views.py#my_reviews`
- Diagram: none, because it only shows a list

### Post a gig

- Open: http://127.0.0.1:8000/create-gig/ signed in as `band_user_1`
- Do: fill in every field, with today or a later date, and press Post gig
- Expect: "Posting your gig. This can take a few seconds.", then My gigs opens and shows the new one. It is also at http://127.0.0.1:8000/gigs/ under its city and instrument, and says Venue, City
- Also try: a field left empty, a date in the past, a description over 1000 characters, a venue and city that are over 98 characters together, and `Leeds, UK` or `Leeds LS1` as the city. The message is next to the field, the first wrong field has the focus and everything typed stays. Press Post gig twice in quick succession: one gig is posted. Stop the app and press Post gig: "We could not confirm that your gig was posted. Look in My gigs before you try again.", the form stays and can be sent again. Signed out, the address leads to the login page and back. As `musician_1` it says "Only bands can post gigs.". With JavaScript switched off it says "Turn on JavaScript to post a gig.". With `DEMO_MODE=true` a message says that changes are not saved
- Code: `gigs/views.py#create_gig`, `gigs/views.py#create_gig_listing`, `gigs/forms.py#ListingCreateForm`, `static/find_my_gig/js/post_gig.js`
- Diagram: [Post a gig](diagrams/post-gig.md)

### Fill in your profile

- Open: http://127.0.0.1:8000/dashboard/my-profile/ signed in as `musician_1`, then as `band_user_1`
- Do: change every field, choose a picture, add a link, press Remove next to another one and press Save profile
- Expect: the picture shows before saving and a new link says "Not saved yet". Then "Profile saved.", What others see changes too, and everything is there after a reload. A band has a name instead of an age, names, an instrument and links
- Also try: an empty username, `band_user_1` as the username of `musician_1`, `151` as the age, 501 characters about you, `ftp://example.com` as a link, a text file named `a.png` and a picture over 5 MB. The message is next to the field, the first wrong field has the focus and everything typed stays. Take out the age and save: it stays empty. Press Save profile twice in quick succession: it is sent once. Stop the app and press it: "We could not confirm that your profile was saved.", and the form can be sent again without doubling a link. Make an account with [Sign up](#sign-up): one line says what to fill in first, and each empty part says what goes there. With JavaScript switched off the profile can be read. With `DEMO_MODE=true` a message says that changes are not saved
- Code: `gigs/directory.py#my_profile`, `gigs/views.py#update_profile`, `gigs/forms.py#MusicianEditForm`, `static/find_my_gig/js/profile.js`
- Diagram: [Your profile](diagrams/profile.md)

### Delete your account

- Open: http://127.0.0.1:8000/dashboard/my-profile/ signed in to an account you made with [Sign up](#sign-up)
- Do: press Delete account, then Cancel. Press it again and confirm
- Expect: the question says what is deleted with the account, for a band also its gigs with their applications and reviews. Cancel and Escape change nothing. After confirming, the gig list says "Your account was deleted.", you are signed out, and the username and password no longer work
- Also try: stop the app and confirm: "We could not confirm that your account was deleted." and you stay on the page
- Code: `gigs/views.py#delete_account`, `static/find_my_gig/js/profile.js`
- Diagram: [Your profile](diagrams/profile.md#deleting-the-account)

### Review a gig

- Open: http://127.0.0.1:8000/gigs/7/ signed in as `musician_1`, after `band_user_1` accepted the application
- Do: press Leave a review, choose a rating, write a review and press Send review
- Expect: "Your review has been successfully published!" on the gig page, which now says "You reviewed this gig."
- Also try: sending it empty, which shows an error under each field and puts the cursor in the first one. A second review, and a review without an accepted application, at http://127.0.0.1:8000/gigs/7/gig_review/ : both are refused with a message
- Code: `gigs/views.py#submit_review`, `gigs/reviews.py#gig_review_problem`
- Diagram: [Review](diagrams/review.md)

### Look at bands and musicians

- Open: http://127.0.0.1:8000/bands/ in a window at least 960 px wide, then again in one narrower than that
- Do: press a row, then Musicians in the switch at the top, and choose Bass in All instruments
- Expect: the profile is shown on the right, or in a sheet from the bottom, with its text, a band's open gigs or a musician's links, and the reviews with stars and words such as "4 out of 5". The address gets `band=` or `musician=` and a number. After Bass the list and the number of musicians change
- Also try: page 2 of the musicians, Escape, the round button and the back button, which close the sheet and keep the place and the focus. Open a row in a new tab, or with JavaScript switched off: it is a full page, such as http://127.0.0.1:8000/bands/2/ . A profile without a picture shows none, and one without text, gigs or reviews says so. `?musician=99999` says "This musician is no longer there."
- Code: `gigs/directory.py`, `static/find_my_gig/js/list_page.js`, `static/find_my_gig/js/details_panel.js`
- Diagram: [Open a gig from the list](diagrams/gig-details.md), which works the same way here

### Reach out to a musician

- Open: http://127.0.0.1:8000/musicians/1/ signed in as `band_user_1`. The same button is on http://127.0.0.1:8000/musicians/?musician=1
- Do: press Reach out, write a message and press Send message
- Expect: "Message sent to musician_1." and, in place of the button, "You have reached out to this musician.", also after a reload. `musician_1` sees the message at http://127.0.0.1:8000/dashboard/inbox/
- Also try: open the form in two tabs and send from both: the second says "You have already reached out to this musician." Send an empty message or one over 500 characters: the reason is next to the field. Press Send message twice in quick succession: one message arrives. Signed out, or as `musician_1` at http://127.0.0.1:8000/musicians/2/ , there is no button and the page says who may reach out. `musician_1` reads "This is your profile." at http://127.0.0.1:8000/musicians/1/
- Code: `gigs/views.py#send_interest`, `gigs/views.py#my_inbox`, `static/find_my_gig/js/reach_out.js`
- Diagram: [Reach out](diagrams/reach-out.md)

### Review a musician

- Open: http://127.0.0.1:8000/musicians/5/ signed in as `band_user_1`, who accepted `musician_5` for gig 7
- Do: press Leave a review, choose a rating, write a review and press Send review
- Expect: "Your review has been published." on the profile, which now shows the review and "You reviewed this musician."
- Also try: sending it empty, which shows an error under each field. A second review at http://127.0.0.1:8000/musicians/5/review/ , and a review of a musician who was not accepted at http://127.0.0.1:8000/musicians/2/review/ : both are refused with a message
- Code: `gigs/views.py#submit_musician_review`, `gigs/reviews.py#musician_review_problem`
- Diagram: [Review](diagrams/review.md)

### Use the side menu

The profile pages do not have the new layout yet. They still show the old navigation.

- Open: http://127.0.0.1:8000/
- Do: press the round button with three dots at the top right
- Expect: a panel from the right with Gigs, Bands, Musicians, Sign in and Sign up. Gigs is marked as the current page
- Also try: Tab, which stays in the panel, and Escape, which closes it and returns to the button. With JavaScript switched off the button still opens the panel. Signed in as `musician_1` or `band_user_1`, open http://127.0.0.1:8000/gigs/ : the panel has that role's pages and Sign out
- Code: `templates/gigs/_menu.html`, `static/find_my_gig/js/menu.js`, `gigs/context_processors.py#menu`
- Diagram: none, because it is a list of links that opens in the browser

### Look around the read-only demo

- Open: http://127.0.0.1:8000/ after starting the app with `DEMO_MODE=true` exported as well
- Do: press Try as musician in the banner, open gig 7 and press Apply
- Expect: the musician dashboard first, then a message that this is a read-only demo. Nothing is saved
- Also try: signing up or logging in with a password. Both show the read-only page with status 403. Go back returns to the form, or leads to the gig list when JavaScript is switched off
- Code: `gigs/demo.py#ReadOnlyDemoMiddleware`, `gigs/demo.py#demo_start`
- Diagram: [Read-only demo](diagrams/demo.md)
