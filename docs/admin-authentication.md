# Admin authentication — API contract (BE-A-AUTH-01, BE-A-AUTH-02)

Backend for features **A-AUTH-01** (login + MFA) and **A-AUTH-02** (session management +
reauthentication), workflow A-W-01. Frontend counterparts: **FE-A-AUTH-01**, **FE-A-AUTH-02**.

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
  | `session_not_found`   | 404  | Session id unknown, not yours, or already gone (indistinguishable).   |
  | `reauth_required`     | 403  | Sensitive action: reauthenticate for `details.action`/`resourceId`.   |
  | `reauth_failed`       | 403  | Wrong password/code during reauthentication. Session is still valid. |
  | `invalid_reauth_challenge` | 403 | Reauth challenge unknown, used, superseded, from another session. |
  | `reauth_challenge_expired` | 403 | Reauth challenge timed out → start a new one.                    |
  | `auth_unavailable`    | 503  | Session store unreachable; request refused (fail-closed). Retry.      |

  **Rule of thumb for clients:** `401` from any admin endpoint always means "this session is
  over → go to admin login". Reauthentication problems are never `401`.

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
accepts `role` (administrator access is never granted through a merchant record). A `PATCH` whose
body contains `isActive` is a sensitive action (`users.set_status`, bound to `:id`) and needs a
reauthentication grant — see below. The old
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
- Idle: `ADMIN_SESSION_IDLE_MINUTES` (default 30). Any authenticated admin request resets it,
  **except** background polling: send `X-Admin-Activity: passive` on polls (or the route is marked
  `@PassiveAdminActivity()`) and the request is validated without extending the session.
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

## Session management (BE-A-AUTH-02)

### Architecture

Admin sessions are **server-managed**: the cookie holds an opaque 256-bit token; PostgreSQL holds
only its SHA-256 (`admin_sessions`). On **every** protected request the API reads that row and
checks, in order: exists → not revoked → absolute expiry → idle expiry → account still `active`
with MFA → role/permissions (read fresh). There is no session cache, so the database is the single
authority: a revocation written by any API instance applies to the very next request on every
instance. If the database cannot be reached, admin requests fail **closed** with `503
auth_unavailable`; they are never accepted unverified. Cleanup jobs only delete dead rows;
they are not what enforces expiry.

Session states are derived, not stored: `ACTIVE` (authenticates), `EXPIRED` (absolute or idle
limit passed), `REVOKED` (`revokedAt` set: logout, revoked by the admin, bulk revoke, expiry
observed, account suspended/disabled, MFA/password reset). Any other token is simply invalid
(`401`).

### `GET /admin/auth/sessions`

My active sessions only; whose sessions and which is current come from the cookie, never from
input. Expired/revoked sessions are excluded even if cleanup has not run.

```json
{
  "currentSessionId": "3c1e…",
  "sessions": [
    {
      "id": "3c1e…",
      "current": true,
      "status": "ACTIVE",
      "device": "Desktop",
      "browser": "Chrome",
      "operatingSystem": "Windows",
      "ipAddress": "203.0.113.7",
      "location": null,
      "createdAt": "…", "lastActiveAt": "…", "expiresAt": "…",
      "idleExpiresAt": "…", "mfaVerifiedAt": "…"
    }
  ]
}
```

The current session is listed first. `device`/`browser`/`operatingSystem` come from the stored
User-Agent and are `null` when unknown (never guessed). `location` is always `null`: no trusted
geolocation source is configured. Tokens, hashes and credentials are never returned.

### `DELETE /admin/auth/sessions/:sessionId`

- **Another of my sessions:** sensitive action `sessions.revoke` bound to that `sessionId` →
  without a grant: `403 reauth_required` (`details: { action, resourceId }`).
  Success: `200 { "success": true, "revoked": true, "currentSessionRevoked": false }`.
  Repeating it: `200 { …, "revoked": false }` (idempotent).
- **My current session:** no reauthentication; behaves as logout. `200 { "success": true,
  "revoked": true, "currentSessionRevoked": true }` and the cookie is cleared — send the user to
  the admin login. (The existing UI blocks this and offers "Sign out" instead; both are fine.)
- **Unknown id, malformed id, or another admin's session:** identical `404 session_not_found`.
  Attempts on another admin's session are audited as suspicious.

### `POST /admin/auth/sessions/revoke-others`

Sensitive action `sessions.revoke_others` (no resource). `200 { "success": true, "revokedCount": 2 }`.
The current session is identified server-side and kept; this runs in one transaction that locks
the admin's sessions, so if the current session was revoked concurrently nothing is revoked and the
call returns `401`. Repeating it returns `revokedCount: 0`. Sessions created by a *new* login
after the call completes are not affected (they passed password + MFA themselves).

### `POST /admin/auth/logout`

Unchanged from BE-A-AUTH-01: revokes the current session server-side, clears the cookie, `204`,
idempotent.

## Reauthentication for sensitive actions

Sensitive operations are listed in one place, `core/sensitive-actions.ts`, and enforced on the
server by the `@RequiresReauth(action)` guard; if it fails, the operation does not run.

| Action                     | Resource       | Where                                             |
| -------------------------- | -------------- | ------------------------------------------------- |
| `sessions.revoke`          | session id     | `DELETE /admin/auth/sessions/:id` (not current)    |
| `sessions.revoke_others`   | —              | `POST /admin/auth/sessions/revoke-others`          |
| `users.set_status`         | merchant id    | `PATCH /admin/users/:id` with `isActive` in body   |
| `admin.mfa.change`, `admin.credentials.change`, `admins.manage` | reserved | CLI-only today; future HTTP endpoints must use them |

### Flow

```
operation ─► 403 { code: "reauth_required", details: { action, resourceId } }
POST /admin/auth/reauthenticate        { action, resourceId? }
   ─► 200 { challengeToken, action, resourceId, factors: ["password","totp"], expiresAt }
POST /admin/auth/reauthenticate/verify { challengeToken, password, code }
   ─► 200 { reauthenticated: true, action, resourceId, grantExpiresAt }
retry the operation ─► runs once
```

- The challenge is bound to **this admin and this session**, the action and (where relevant) the
  resource; it expires after `ADMIN_REAUTH_CHALLENGE_TTL_MINUTES` (default 5), allows 5 attempts,
  is single-use, and starting a new one for the same scope cancels the previous one.
- The resulting grant authorizes **one** execution of exactly that action on exactly that resource
  within `ADMIN_REAUTH_GRANT_TTL_MINUTES` (default 5). It does not authorize other actions or
  resources, and it dies with the session.
- Factors: `ADMIN_REAUTH_FACTORS` (default `password,totp`). TOTP is always required; a code
  already used (for login or a previous reauth) is rejected.
- Failures: `403 reauth_failed` (retry with the same challenge), `403 invalid_reauth_challenge`
  (after 5 failures, reuse, or another session's challenge → start again), `403
  reauth_challenge_expired`, `429 rate_limited` (5 failures / 15 min per admin, 20 starts / 15 min
  per session). None of these end the session.

## Audit events

All in `admin_audit_events` (plus one structured log line each). Never stored: passwords, TOTP
codes, cookies, tokens or their hashes, keys.

`login_password_verified`, `login_failed`, `login_succeeded`, `login_rate_limited`,
`session_created`, `mfa_verified`, `mfa_failed`, `mfa_rate_limited`, `mfa_challenge_expired`,
`mfa_challenge_invalid`, `mfa_replay_rejected`, `mfa_enrollment_started`, `mfa_enrolled`,
`session_expired`, `session_revoked`, `session_revoke_denied`, `sessions_revoked_bulk`,
`invalid_session_access`, `logout`, `reauth_required`, `reauth_challenge_created`,
`reauth_succeeded`, `reauth_failed`, `sensitive_action_authorized`, `suspicious_activity`,
`admin_provisioned`, `admin_status_changed`, `admin_mfa_reset`, `admin_password_reset`.

Per-request "session accessed" events are intentionally not recorded (one row per admin request
would bury the signal); every access still updates `lastSeenAt` unless passive.

## Cleanup

`AdminAuthCleanupJob` runs every `ADMIN_AUTH_CLEANUP_INTERVAL_MINUTES` (default 60; `0` disables)
on each API instance; `pnpm admin purge` does the same on demand. It deletes login challenges and
reauth challenges dead for over a day, idle throttle rows, and sessions that expired or were
revoked more than 30 days ago. It never touches active sessions or audit rows, and every delete is
idempotent, so concurrent runs are safe.

