# Sign-up

One request makes the account and its profile together. If either fails, neither is kept.

```mermaid
sequenceDiagram
  participant Visitor
  participant Signup
  participant Form
  participant Profile
  Visitor->>Signup: send the form
  alt no account type, or a band without a valid name
    Signup-->>Visitor: the form with a message
  else
    Signup->>Form: check username, email and password
    alt not valid
      Signup-->>Visitor: the form with the errors
    else valid
      Signup->>Form: save the user
      Signup->>Profile: make a musician or a band
      Signup-->>Visitor: signed in, own profile page
    end
  end
  %% Visitor = outside
  %% Signup = gigs/views.py#signup_choice
  %% Form = gigs/forms.py#UserSignUpForm
  %% Profile = gigs/models.py
```
