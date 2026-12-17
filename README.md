# salescoach

## Territory planner

Private pages live at `/territory`. The login URL is `/territory/login` (`https://www.collegeworkscoach.com/territory/login` in production).

Visiting `/territory` or anything under it, including future `/api/territory` routes, requires a valid session. Pages redirect to the login screen. API calls that do not accept HTML receive `401`. Sign-in stays closed when either environment variable below is missing or invalid.

This repository is public. Do not commit passwords, hashes, or secrets. Set both variables on the Vercel project `salescoach` (Production, and Preview if preview URLs should work), then deploy. Adding a person later is an env change and a redeploy, not a code change.

### `TERRITORY_SESSION_SECRET`

UTF-8 string used as the HMAC key for the session cookie. It must be at least 32 bytes. Generate one with:

```bash
openssl rand -base64 48
```

The cookie is named `territory_session`. It is `HttpOnly`, `SameSite=Lax`, and `Secure` when `NODE_ENV` is `production`. It expires after 30 days. Rotating this secret signs everyone out.

### `TERRITORY_USERS`

A single-line JSON array. Each object has `username` and `hash`. `username` may be a short name or an email. Matching is case-insensitive.

```json
[{"username":"sean","hash":"scrypt$v1$131072$8$1$32$<salt>$<hash>"}]
```

Hash format, 8 dollar-separated fields:

```text
scrypt$v1$<N>$<r>$<p>$<keylen>$<saltBase64url>$<hashBase64url>
```

The script writes `N=131072`, `r=8`, `p=1`, `keylen=32`, a 16-byte salt, and a 32-byte scrypt digest, both unpadded base64url. Node `crypto.scrypt` is used with `maxmem` of 256 MiB. Comparison at login is constant-time.

Generate a hash (stdin keeps the password out of shell history):

```bash
printf '%s' 'your password' | node scripts/hash-territory-password.mjs
```

Paste the stdout line into that user's `hash` field. To add a login, append another `{"username","hash"}` object and redeploy. Removing a user from the array revokes access on the next request.

### `TERRITORY_USER_SCOPES`

Optional. Server-only JSON. Each key is a lowercase username. `states` is an array of 2-letter state codes. A user who is not listed keeps access to every state. Do not commit real usernames or scopes.

```json
{"alex":{"states":["OH"]}}
```

Set it on the Vercel project and redeploy. An invalid value fails closed with a configuration error instead of opening every state.

### Territory data

Market scores, statuses, colleges, and Sherwin-Williams stores are not in this repo. They live in a private Supabase Postgres database. The app reads and writes them only on the server, with the service role key. Do not add a `NEXT_PUBLIC_` prefix to either variable, and do not put the service role key in client code.

Set both on the Vercel project `salescoach` (Production, and Preview if preview URLs should work):

- `TERRITORY_SUPABASE_URL` — project URL, like `https://<ref>.supabase.co`
- `TERRITORY_SUPABASE_SERVICE_KEY` — service role key, not the anon or publishable key

Apply `supabase/territory_schema.sql` in the Supabase SQL editor, then load the four tables. The schema enables row level security and grants nothing to `anon` or `authenticated`. A missing status row is treated as unfilled. Writers should set `updated_at` and `updated_by`; the app does that from the signed-in username.

If either Supabase variable is missing, `/territory` loads and the APIs return a clear configuration error. For a local sample map only, set `TERRITORY_USE_FIXTURE=1` and leave both Supabase variables unset. That flag generates fake scores from the public zip boundaries. Do not set it on Vercel.

Zip polygons are public-domain Census 2020 ZCTA cartographic boundaries (`cb_2020_us_zcta520_500k`), simplified to about 220 meters and stored in `public/territory/zcta.json`. The file covers Colorado, Illinois, Indiana, Iowa, Kansas, Michigan, Minnesota, Missouri, Nebraska, North Dakota, Ohio, Oklahoma, South Dakota, Wisconsin, Northwest Arkansas (Benton, Washington, Madison, Carroll, Crawford, Sebastian, Boone, and Franklin counties), Texas ZCTAs whose Census interior point is at or south of 31°N, and the additional Census ZCTAs in `scripts/extra-zctas.txt`. The map draws only zips the API returns. The zoomed-out view uses one topology-simplified copy of those polygons (`lib/territory/zipSource.mjs`), so neighboring zips keep the same edge. At zoom 8 and closer the original boundaries are drawn for the area on screen. The loading overlay stays up until the base map and the zip shapes have both drawn. A zip with no polygon is a circle at its latitude and longitude. Rebuild the file with `node scripts/build-zcta-topology.mjs` (needs network and `npx mapshaper`).

The browser does not request `/territory/zcta.json`. `predev` and `prebuild` copy it to `public/boundaries/zcta-<hash>.json`, and the map loads that content-hashed URL. A new boundary file is a new address, so a stale cached copy cannot stick. That path is outside the login middleware. Login redirects and other gated responses are `Cache-Control: private, no-store`. State outlines are Census cartographic boundaries from the us-atlas `states-10m` file at `public/geography/us-states-10m.json`.

Authenticated routes, all behind the same session as `/territory`:

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/territory/zctas` | Zip attributes plus status. Attribute rows are cached in the server process for 10 minutes. Status is read on each request. |
| `GET` | `/api/territory/pins` | Colleges and Sherwin-Williams stores. |
| `PATCH` | `/api/territory/status` | One or many `{ zcta, status, internName?, notes? }` updates. |
| `POST` | `/api/territory/import` | CSV preview (`commit: false`) or import (`commit: true`). |
| `GET` | `/api/territory/export` | CSV of every zip. |
