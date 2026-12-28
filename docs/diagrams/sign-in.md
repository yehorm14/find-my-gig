# Sign in

A Sign in link carries the address of the page it is on, except on the account pages and on a start page where nothing is chosen yet. On the gigs page it follows the filters and the open gig. Apply and Save lead back to the page of the gig. Only the login view decides whether to open that address, and it uses Django's own check, so a link made by someone else cannot send a person to another site.

```mermaid
sequenceDiagram
  participant Visitor
  participant Link
  participant Login
  participant Form
  Visitor->>Link: press Sign in on a page
  Link->>Login: login page, with the address of that page
  Login-->>Visitor: the form
  Visitor->>Login: username and password
  Login->>Form: check them
  alt not right
    Form-->>Visitor: the form with the error, the way back is kept
  else right, and the address is on this site
    Login-->>Visitor: signed in, back on that page
  else right, but no address or one on another site
    Login-->>Visitor: signed in, dashboard
  end
  %% Visitor = outside
  %% Link = gigs/context_processors.py#sign_in
  %% Login = gigs/urls.py
  %% Form = gigs/forms.py#SignInForm
```
