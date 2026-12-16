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
