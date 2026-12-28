# Reach out

What happens when a band sends a musician its one message. The rule and its lock are explained in [ADR-010](../decisions/ADR-010-one-message-without-a-database-rule.md). The page says who may reach out when someone else looks, and has no form for them.

```mermaid
sequenceDiagram
  participant Band
  participant Form
  participant Sender
  participant Reach
  participant Messages
  Band->>Form: press Reach out, write, press Send message
  alt empty or too long
    Form-->>Band: the reason next to the field
  else fine
    Form->>Sender: address and message
    Sender->>Reach: POST with the CSRF token
    alt session has ended
      Reach-->>Sender: 401
      Sender-->>Band: login page, then back here
    else signed in
      Reach->>Messages: lock the band, look for an earlier message
      alt there is one
        Reach-->>Sender: 400 with the sentence
        Sender-->>Band: "You have already reached out to this musician."
      else first message
        Reach->>Messages: add it
        Reach-->>Sender: success
        Sender-->>Band: "Message sent to musician_1."
      end
      Sender->>Sender: load the profile again, a note takes the place of the form
    end
  end
  %% Band = outside
  %% Form = static/find_my_gig/js/reach_out.js
  %% Sender = static/find_my_gig/js/changes.js#sendChange
  %% Reach = gigs/views.py#send_interest
  %% Messages = gigs/models.py#BandInterest
```
