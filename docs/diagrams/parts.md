# Parts

How the parts fit together. Every request passes the demo guard first, and dependencies only point down, towards the data model.

```mermaid
flowchart TD
  Browser["Browser scripts"] --> Demo["Demo guard"]
  Demo --> Routes
  Routes --> Views["Pages and JSON actions"]
  Routes --> Directory["Public directory"]
  Routes --> Forms
  Views --> Reviews["Review rules"]
  Views --> Forms["Input rules"]
  Views --> Filters["Gig filters"]
  Views --> Models
  Directory --> Models
  Directory --> Reviews
  Directory --> Forms
  Directory --> Filters
  Reviews --> Models["Data model"]
  Forms --> Models
  Filters --> Models
  Models --> Database[("SQLite")]
  %% Browser = static/find_my_gig/js
  %% Demo = gigs/demo.py#ReadOnlyDemoMiddleware
  %% Routes = gigs/urls.py
  %% Views = gigs/views.py
  %% Directory = gigs/directory.py
  %% Reviews = gigs/reviews.py
  %% Forms = gigs/forms.py
  %% Filters = gigs/gig_filters.py
  %% Models = gigs/models.py
  %% Database = outside
```
