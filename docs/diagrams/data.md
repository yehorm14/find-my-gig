# Data

What is stored. A `User` is a musician or a band, depending on which profile it has. Applications and reviews belong to the `User`, not to the profile. Deleting a gig also deletes its applications and its reviews.

```mermaid
erDiagram
  User ||--o| Musician : "is"
  User ||--o| Band : "is"
  Band ||--o{ Listing : "posts"
  User }o--o{ Listing : "bookmarks"
  User ||--o{ Application : "sends"
  Listing ||--o{ Application : "receives"
  User ||--o{ Review : "writes and receives"
  Listing |o--o{ Review : "is about"
  Band ||--o{ BandInterest : "sends"
  Musician ||--o{ BandInterest : "receives"
  Musician ||--o{ MediaLink : "shows"
  %% User = outside
  %% Musician = gigs/models.py#Musician
  %% Band = gigs/models.py#Band
  %% Listing = gigs/models.py#Listing
  %% Application = gigs/models.py#Application
  %% Review = gigs/models.py#Review
  %% BandInterest = gigs/models.py#BandInterest
  %% MediaLink = gigs/models.py#MediaLink
```
