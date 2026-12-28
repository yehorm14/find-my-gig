# Start on Render

What happens on every start, before the live site answers. The build has already run the same migrations and population script once. Whether a start finds that database or an empty one is not known. If it is empty, up to 40 pictures are downloaded before the web server starts, with a five second limit each, so a slow picture host delays the site.

```mermaid
sequenceDiagram
  participant Render
  participant Migrations
  participant Seed
  participant Pictures
  participant Server
  Render->>Migrations: migrate
  Render->>Seed: run the population script
  alt users already exist
    Seed-->>Render: skip, and lock the sample passwords
  else empty database
    loop each band and musician
      Seed->>Pictures: download a picture
      Pictures-->>Seed: picture, or none
    end
    Seed-->>Render: sample data is there
  end
  Render->>Server: start gunicorn
  %% Render = render.yaml
  %% Migrations = gigs/migrations
  %% Seed = population_script.py#populate
  %% Pictures = outside
  %% Server = find_my_gig/wsgi.py
```
