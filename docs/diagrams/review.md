# Review

How a musician reviews the band behind a gig. The rules run when the form is opened and again when it is sent. A band reviewing a musician works the same way, through `musician_review_problem`.

```mermaid
sequenceDiagram
  participant Musician
  participant Submit
  participant Rules
  participant Reviews
  Musician->>Submit: open or send the form
  Submit->>Rules: may this person review this gig?
  alt own gig, not a musician, not accepted, or already reviewed
    Rules-->>Submit: the reason
    Submit-->>Musician: gig page with the reason
  else may review
    alt rating or comment is wrong
      Submit-->>Musician: the form again, errors next to their fields, status 400
    else fine
      Submit->>Reviews: store the review
      Submit-->>Musician: gig page, "published"
    end
  end
  %% Musician = outside
  %% Submit = gigs/views.py#submit_review
  %% Rules = gigs/reviews.py#gig_review_problem
  %% Reviews = gigs/models.py#Review
```
