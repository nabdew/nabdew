# Admin authentication — API contract (BE-A-AUTH-01)

Backend for feature **A-AUTH-01** (workflow A-W-01). Frontend counterpart: **FE-A-AUTH-01**.
Session management (listing/revoking sessions) builds on the same tables in **BE-A-AUTH-02**.

## Model in one paragraph

Administrators are a **separate identity** (`admin_accounts`), not merchant users with a flag.
They sign in at the Nest API with email + password, then **must** pass TOTP MFA. Only after the
TOTP step does the API create a server-side admin session and set an HttpOnly cookie. Merchant
Better Auth sessions — including legacy merchant rows whose `role` column says `admin` — are never
accepted on admin routes. There is no public registration: accounts are created with the operator
CLI (`pnpm admin create`).

```
POST /admin/auth/login ──► 200 { mfaRequired, step, challengeToken }      (no cookie, no session)
        │
        ├─ step = "verify" ─► POST /admin/auth/mfa/verify { challengeToken, code }
        │                         └─► 200 + Set-Cookie (session)            ← only place a session is born
        │
        └─ step = "enroll" ─► POST /admin/auth/mfa/enrollment { challengeToken }
                                  └─► 200 { otpauthUri, secret, … }        (show QR once)
                              POST /admin/auth/mfa/enrollment/verify { challengeToken, code }
                                  └─► 200 + Set-Cookie (session)            ← MFA activated here
```

All paths below are relative to `/api/v1` (reachable from the browser through the Next.js rewrite).

## Conventions

- JSON bodies, camelCase (the project's existing convention). `Cache-Control: no-store` on every
  auth response.
- **Errors** use the global shape plus a stable `code`:

  ```json
  { "statusCode": 401, "error": "UNAUTHORIZED", "message": "Invalid email or password.",
    "code": "invalid_credentials", "path": "/api/v1/admin/auth/login" }
  ```

  Branch on `code`, never on `message`.

  | code                  | HTTP | Meaning / what the UI should do                                       |
  | --------------------- | ---- | --------------------------------------------------------------------- |
  | `invalid_credentials` | 401  | Generic login failure (wrong password, unknown, suspended, disabled…) |
  | `invalid_mfa_code`    | 401  | Wrong/stale TOTP code. Same challenge may be retried.                 |
  | `invalid_challenge`   | 401  | Challenge expired, used, or exhausted → restart at the login form.    |
  | `rate_limited`        | 429  | Too many attempts. `Retry-After` header + `retryAfter` (seconds).     |
  | `unauthenticated`     | 401  | No/invalid/revoked admin session → go to admin login.                 |
  | `session_expired`     | 401  | Idle or absolute timeout → "session expired" message, then login.    |
  | `forbidden`           | 403  | Signed in, but the role lacks the permission.                         |
  | `invalid_origin`      | 403  | CSRF check failed (missing/foreign `Origin`).                         |

  Request validation failures return **400** without a `code` (standard ValidationPipe output).
  Unknown body fields (e.g. `role`, `isAdmin`) are rejected with 400, not ignored.

- **CSRF**: every non-GET admin request must carry an `Origin` (or `Referer`) in
  `AUTH_TRUSTED_ORIGINS`. Browsers do this automatically; server-side callers (Next server actions)
  must set it — `apps/web/src/lib/api.ts` already does.
- **Cookie**: `nabdew_admin_session` in development; `__Host-nabdew_admin_session` whenever HTTPS
  is used (always in production). `HttpOnly; SameSite=Strict; Path=/; Max-Age=<session TTL>`,
  `Secure` under HTTPS. It is distinct from the merchant Better Auth cookie and is never readable
  from JavaScript. Server-side callers that proxy these endpoints must relay `Set-Cookie` to the
  browser (see how `admin-sessions.service.ts` relays Better Auth cookies).

## Endpoints

### `POST /admin/auth/login`

Request: `{ "email": string (≤254, email), "password": string (1–128) }`

200 — password accepted, **no session yet**:

```json
{
  "mfaRequired": true,
  "step": "verify",
  "challengeToken": "q0mQ…43 chars base64url…",
  "expiresAt": "2026-12-12T21:35:00.000Z"
}
```

`step` is `"verify"` for enrolled admins (challenge lives 5 minutes) or `"enroll"` for admins who
have not set up MFA yet (10 minutes). Keep `challengeToken` in memory only (not localStorage); it
is useless without the TOTP code and cannot be used as a session.

Errors: 400, 401 `invalid_credentials`, 403 `invalid_origin`, 429 `rate_limited`.

### `POST /admin/auth/mfa/verify`

Request: `{ "challengeToken": string, "code": "123456" }` (exactly 6 digits)

200 + `Set-Cookie` session:

```json
{ "authenticated": true, "admin": { …same shape as GET /admin/auth/me… } }
```

Errors: 401 `invalid_mfa_code` (retry allowed, max 5 per challenge), 401 `invalid_challenge`
(restart login), 429 `rate_limited`.

### `POST /admin/auth/mfa/enrollment`

Only for a `step: "enroll"` challenge. Request: `{ "challengeToken": string }`

200:

```json
{
  "otpauthUri": "otpauth://totp/Nabdew%20Admin:ops%40nabdew.com?secret=…&issuer=Nabdew+Admin&algorithm=SHA1&digits=6&period=30",
  "secret": "JBSWY3DPEHPK3PXP…",
  "issuer": "Nabdew Admin",
  "accountName": "ops@nabdew.com",
  "algorithm": "SHA1",
  "digits": 6,
  "period": 30,
  "expiresAt": "2026-12-12T21:40:00.000Z"
}
```

Render `otpauthUri` as a QR code and offer `secret` for manual entry. The secret is issued **once
per challenge**: calling this again on the same challenge returns 401 `invalid_challenge` and the
user must sign in again. Do not persist or log either value.

### `POST /admin/auth/mfa/enrollment/verify`

Request: `{ "challengeToken": string, "code": "123456" }`

200 + `Set-Cookie` session, same body as `/mfa/verify`. MFA is activated and the account becomes
`active` only at this point. Errors as for `/mfa/verify`.

### `GET /admin/auth/me`

Requires the admin cookie. 200:

```json
{
  "id": "6c0f…uuid",
  "email": "ops@nabdew.com",
  "name": "Ops Lead",
  "role": "admin",
  "permissions": ["users:read", "users:write", "admins:read"],
  "mfaEnabled": true,
  "session": {
    "id": "a1b2…uuid",
    "createdAt": "…",
    "expiresAt": "…",
    "idleExpiresAt": "…",
    "mfaVerifiedAt": "…"
  }
}
```

`session.id` is a database id (safe to show, used by BE-A-AUTH-02), never the cookie value.
Errors: 401 `unauthenticated` / `session_expired` (the response also clears the cookie).

### `POST /admin/auth/logout`

No body. 204, always clears the cookie, revokes the session server-side when there is one.
Idempotent. Requires a trusted `Origin`.

### Admin-only merchant management (moved)

| Method | Path                    | Permission    |
| ------ | ----------------------- | ------------- |
| GET    | `/admin/users`          | `users:read`  |
| GET    | `/admin/users/stats`    | `users:read`  |
| PATCH  | `/admin/users/:id`      | `users:write` |

Query/body shapes are unchanged from the old `/users` admin routes, except that `PATCH` no longer
accepts `role` (administrator access is never granted through a merchant record). The old
`GET /users`, `GET /users/stats` and `PATCH /users/:id` routes were **removed**.

## Roles and permissions

| Role          | Permissions                                              |
| ------------- | -------------------------------------------------------- |
| `support`     | `users:read`                                             |
| `admin`       | `users:read`, `users:write`, `admins:read`               |
| `super_admin` | all of the above + `admins:manage`                       |

Roles are set only by the operator CLI. Frontend route guards are UX; the API is the authority.

## Session lifetime

- Absolute: `ADMIN_SESSION_TTL_MINUTES` (default 480 = 8 h). Activity never extends it.
- Idle: `ADMIN_SESSION_IDLE_MINUTES` (default 30). Any authenticated request resets it.
- A new session is minted on every successful MFA step; any admin cookie the browser presented
  is revoked at that moment (rotation / fixation defence).
- Suspending, disabling, resetting MFA or resetting the password of an admin revokes all of
  their sessions.

## Rate limits (defaults)

| Scope                        | Limit                    | Then                          |
| ---------------------------- | ------------------------ | ----------------------------- |
| Login attempts per client IP | 20 / 15 min              | 15 min block                  |
| Login failures per email     | 5 / 15 min (known or not) | 15 min block                 |
| MFA attempts per client IP   | 30 / 15 min              | 15 min block                  |
| MFA failures per admin       | 5 / 15 min               | 15 min block                  |
| Codes per challenge          | 5                        | challenge invalidated         |

Blocks always expire; there is no permanent lockout an attacker can trigger.

## Provisioning (no public registration)

```bash
pnpm admin create --email ops@nabdew.com --name "Ops Lead" --role admin   # prints one-time password
pnpm admin reset-mfa --email ops@nabdew.com          # lost device: back to enrollment, sessions revoked
pnpm admin reset-password --email ops@nabdew.com     # new one-time password, sessions revoked
pnpm admin set-status --email ops@nabdew.com --status suspended|disabled|active
pnpm admin list
pnpm admin purge                                     # delete expired challenges/throttles/old sessions
```

A new admin is `pending_mfa` and must sign in and enroll before the `--enroll-hours` deadline
(default 72 h); afterwards login fails generically until an operator runs `reset-mfa`.
