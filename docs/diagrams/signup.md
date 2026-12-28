# Sign-up

One request makes the account and its profile together. If either fails, neither is kept. The page drops a second press on the button while the form is being sent, for up to 8 seconds.

```mermaid
sequenceDiagram
  participant Visitor
  participant Signup
  participant Form
  participant Profile
  Visitor->>Signup: send the form
  Signup->>Form: check account type, band name, username, email and password
  alt not valid
    Signup-->>Visitor: the form, each error next to its field
  else valid
    Signup->>Form: save the user
    alt someone took the name since the check
      Signup-->>Visitor: the form, the name already exists
    else saved
      Signup->>Profile: make a musician or a band
      Signup-->>Visitor: signed in, own profile page
    end
  end
  %% Visitor = outside
  %% Signup = gigs/views.py#signup_choice
  %% Form = gigs/forms.py#UserSignUpForm
  %% Profile = gigs/models.py
```
