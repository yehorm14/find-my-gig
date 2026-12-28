# Your profile

What happens when a musician or band saves the own profile. The page sends one request at a time and gives up after 60 seconds, because a picture can take a while. The server saves everything or nothing.

Links that were added or removed wait on the page until the profile is saved. When no answer comes, the page keeps them and sends them again, so the server uses the saved link when the same address arrives twice. An age that is left empty is taken out. A request without an age leaves it as it is.

A file over 5 MB, or one that the browser cannot show, is taken out of the form and explained before anything is sent. The server checks both again.

```mermaid
sequenceDiagram
  participant Person
  participant Page
  participant Saving
  participant Rules
  participant Profile
  Person->>Page: choose a picture
  Page-->>Person: the picture, or why it cannot be used
  Person->>Page: press Save profile
  alt a field is empty or a typed link is wrong
    Page-->>Person: a message next to each field
  else all filled in
    Page->>Saving: POST with the fields, the picture, new and removed links
    Saving->>Rules: check everything
    alt something is wrong
      Saving-->>Page: 400 with the messages of each field
      Page-->>Person: the messages next to the fields, everything stays
    else all fine
      Saving->>Profile: save account, profile and links together
      Saving-->>Page: success with the saved links
      Page-->>Person: "Profile saved.", what others see is loaded again
    else no clear answer
      Page-->>Person: not confirmed, everything stays, send it again
    end
  end
  %% Person = outside
  %% Page = static/find_my_gig/js/profile.js
  %% Saving = gigs/views.py#update_profile
  %% Rules = gigs/forms.py
  %% Profile = gigs/models.py
```

## Deleting the account

The address deletes the account of the person who is signed in, whatever else the request says. What goes with it is in [Data](data.md).

```mermaid
sequenceDiagram
  participant Person
  participant Page
  participant Delete
  participant Account
  Person->>Page: press Delete account
  Page-->>Person: the question, with everything that is lost
  alt Cancel or Escape
    Page-->>Person: nothing changes
  else yes
    Page->>Delete: POST with the CSRF token
    alt confirmed by the server
      Delete->>Account: sign out, then delete the user and all that belongs to it
      Delete-->>Page: success
      Page-->>Person: the gig list, "Your account was deleted."
    else refused, or no clear answer
      Page-->>Person: the reason, or not confirmed, still on the page
    end
  end
  %% Person = outside
  %% Page = static/find_my_gig/js/profile.js
  %% Delete = gigs/views.py#delete_account
  %% Account = gigs/models.py
```
