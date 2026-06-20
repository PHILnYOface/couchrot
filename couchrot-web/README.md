# couchrot-web

Static site for couchrot.app. Hosts:

- `/` — landing page
- `/m/<source>/<source_id>` — media share preview (JS-fetched from Supabase)
- `/users/<username>` — profile share preview (JS-fetched from Supabase)
- `/.well-known/apple-app-site-association` — iOS universal links manifest
- `/.well-known/assetlinks.json` — Android App Links manifest

All routes are static HTML; per-resource data is fetched client-side from
the Supabase REST API using the publishable (anon) key.

## Deploy to Cloudflare Pages

1. Create a new Pages project in the Cloudflare dashboard.
2. **If wiring via Git:** push this folder to a GitHub repo and connect it.
   Set "Build command" to empty and "Build output directory" to `/`.
3. **Or direct upload:** zip the contents of this folder and drag-drop.
4. Add `couchrot.app` as a custom domain.

The `_redirects` file rewrites `/m/*` and `/users/*` to the single-page
templates, so paths like `/m/tmdb_movie/12345` are handled by `/m/index.html`.
The `_headers` file sets the JSON content-type on the well-known files.

## Before universal links will actually open the app

The `.well-known/apple-app-site-association` file references
`TEAMID.app.couchrot.mobile`. Replace `TEAMID` with the 10-character Apple
Developer Team ID once you enroll in the Apple Developer Program.

The `.well-known/assetlinks.json` file has a placeholder SHA-256 fingerprint
that must be replaced with the actual signing certificate fingerprint of
the production Android build (run `keytool -list -v -keystore ...`).

Until those are filled in, tapping a CouchRot link on iOS/Android will land
on this preview page (which itself is useful) rather than opening the app
directly.
