# Read-only demo

With `DEMO_MODE=true` a guard looks at every request before any page does. Only signing in as a sample user and signing out may write, and what they write is the session and the last login time.

```mermaid
sequenceDiagram
  participant Visitor
  participant Guard
  participant Start
  participant Site
  Visitor->>Guard: Try as musician
  Guard->>Start: allowed
  Start-->>Visitor: signed in as musician_1, dashboard
  Visitor->>Guard: open a page
  Guard->>Site: reading is always allowed
  Site-->>Visitor: the page
  Visitor->>Guard: apply, sign up, or any other write
  Guard-->>Visitor: 403, this is a read-only demo
  %% Visitor = outside
  %% Guard = gigs/demo.py#ReadOnlyDemoMiddleware
  %% Start = gigs/demo.py#demo_start
  %% Site = gigs/urls.py
```
