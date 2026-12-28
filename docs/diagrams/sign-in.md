# Sign in

A Sign in link carries the address of the page it is on, except on the account pages, on a page that does not exist, and on a start page where nothing is chosen yet. On the lists of gigs, bands and musicians it follows the filters and the open item, and leads to the plain list again when the sheet is closed. Apply and Save lead back to the page of the gig, and Sign in on a musician's profile to the page of the musician, where a band then finds Reach out. Only the login view decides whether to open that address, and it uses Django's own check, so a link made by someone else cannot send a person to another site. An address that leads to signing in or out counts as none.

```mermaid
sequenceDiagram
  participant Visitor
  participant SignInLink
  participant Login
  participant Form
  Visitor->>SignInLink: press Sign in on a page
  SignInLink->>Login: login page, with the address of that page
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
  %% SignInLink = gigs/context_processors.py#sign_in
  %% Login = gigs/views.py#SignInView
  %% Form = gigs/forms.py#SignInForm
```
