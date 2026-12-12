# Nabdew

A pnpm monorepo for a product foundation: **NestJS API + Next.js App Router**, email/password
authentication, verified identities, session cookies, roles, and admin user management.

The visual system is the Nabdew v2 brand — deep green (`#123D32`), launch lime (`#D5F45B`) and
warm canvas (`#F7F8F0`). The public landing page (GSAP, Lenis and Three.js) lives in
`src/features/landing` and is scoped so it cannot affect the Tailwind workspace UI.

## Stack

| Layer    | Choice                                             |
| -------- | -------------------------------------------------- |
| Web      | Next.js 16, React 19, Tailwind CSS 4              |
| API      | NestJS 12, Prisma 7 (`prisma-client`), PostgreSQL |
| Auth     | Better Auth 1.7, hosted by Next at `/api/auth/*`  |
| Database | PostgreSQL 18 in Docker on `localhost:5433`       |
| Mail     | Mailpit in Docker (`localhost:8026`)              |

## Quick start

```bash
pnpm install
pnpm setup        # writes apps/api/.env and apps/web/.env, generates a shared secret
pnpm infra:up     # PostgreSQL :5433 + Mailpit :8026
pnpm db:migrate   # create the schema
pnpm db:seed      # demo@nabdew.local (merchant)
pnpm admin create --email you@example.com --name "Your Name"   # platform admin, one-time password
pnpm dev          # web :3000 · api :3001
```

Open <http://localhost:3000>. Verification and password-reset mail lands in
<http://localhost:8026>.

### Seeded accounts

| Role     | Email               | Password          |
| -------- | ------------------- | ----------------- |
| Merchant | `demo@nabdew.local` | `NabdewDemo!2026` |

Pre-verified. New sign-ups must click the link in Mailpit before they can sign in.

Platform administrators are never seeded. `pnpm admin create` prints a one-time password; the
admin must enroll an authenticator app (TOTP) on first sign-in. See
[`docs/admin-authentication.md`](docs/admin-authentication.md).

## How authentication is split

Better Auth runs **only in the web app**. Its Next route handler owns sign-up, sign-in, email
verification, password reset and sign-out, and writes an HttpOnly session cookie.

The Nest API never issues a session. `SessionGuard` resolves the incoming cookie against the same
database through `@nabdew/shared/betterAuth` and attaches the domain identity to the request:

```
Browser → Next page → /api/v1/* rewrite → Nest SessionGuard → resolveIdentity → handler
```

Consequences worth knowing:

- One auth definition (`apps/api/shared/betterAuth.ts`) is used by both processes, so cookie,
  password and rate-limit behaviour cannot drift.
- Domain access checks live in Nest guards/services, not in page components alone.
- Deactivating an account revokes its auth sessions immediately and the guard rejects the cookie.
- The domain `User` row reuses the Better Auth user id, so every `userId` stays stable.

### Admin authentication is separate

Platform administrators do **not** use Better Auth. They are rows in `admin_accounts`, sign in at
`/api/v1/admin/auth/*` on the Nest API, and must pass TOTP MFA before the API creates a
server-side admin session (`admin_sessions`, HttpOnly `SameSite=Strict` cookie). Admin routes accept
only that cookie, so no merchant session — whatever its legacy `role` value — grants admin access.
There is no registration endpoint; accounts come from the operator CLI (`pnpm admin …`). Full
contract: [`docs/admin-authentication.md`](docs/admin-authentication.md).

## Layout

```
apps/
  api/
    prisma/            schema, migrations, seed
    shared/            database, auth, mail, env, password policy, ids
    src/
      framework/       Nest bootstrap, guards, decorators, error filter
      modules/health/  liveness + database probe
      modules/admin-auth/  admin login, MFA, sessions, guards (core/ is framework-free)
      modules/users/   profile; admin list/stats/update under /admin/users
    scripts/admin.ts   operator CLI: create/suspend admins, reset MFA or password
  web/
    src/app/           marketing, (auth), (workspace), /api/auth/[...all]
    src/features/      auth, profile, admin server actions + forms
    src/features/landing/  v2 landing page (components, GSAP/Three, scoped CSS)
    src/components/    ui primitives, brand mark, workspace shell
    src/lib/           API gateway, validation, formatting
    src/server/        identity resolution + redirects
```

## Endpoints

| Method | Path                  | Access | Purpose                              |
| ------ | --------------------- | ------ | ------------------------------------ |
| GET    | `/api/v1/health`      | public | service + database status            |
| GET    | `/api/v1/users/me`    | user   | current profile                      |
| PATCH  | `/api/v1/users/me`    | user   | update name, bio, job, company, tz   |
| POST   | `/api/v1/admin/auth/login`                  | public       | admin email + password → MFA challenge |
| POST   | `/api/v1/admin/auth/mfa/verify`             | challenge    | TOTP → admin session cookie            |
| POST   | `/api/v1/admin/auth/mfa/enrollment`         | challenge    | issue TOTP secret (pending admins)     |
| POST   | `/api/v1/admin/auth/mfa/enrollment/verify`  | challenge    | first TOTP → MFA on + session          |
| GET    | `/api/v1/admin/auth/me`                     | admin        | current administrator                  |
| POST   | `/api/v1/admin/auth/logout`                 | admin        | revoke session, clear cookie           |
| GET    | `/api/v1/admin/users`                       | `users:read` | search/filter/paginate accounts        |
| GET    | `/api/v1/admin/users/stats`                 | `users:read` | account counters                       |
| PATCH  | `/api/v1/admin/users/:id`                   | `users:write`| change name or activation (reauth)     |
| GET    | `/api/v1/admin/auth/sessions`               | admin        | my active sessions, current flagged    |
| DELETE | `/api/v1/admin/auth/sessions/:id`           | admin        | revoke one of my sessions (reauth)     |
| POST   | `/api/v1/admin/auth/sessions/revoke-others` | admin        | revoke all my other sessions (reauth)  |
| POST   | `/api/v1/admin/auth/reauthenticate`         | admin        | start step-up for a sensitive action   |
| POST   | `/api/v1/admin/auth/reauthenticate/verify`  | admin        | password + TOTP → single-use grant     |

## Commands

```bash
pnpm dev              # both apps
pnpm typecheck        # both apps
pnpm lint             # both apps
pnpm build            # both apps
pnpm test             # policy, form validation and admin-auth unit/flow tests
pnpm test:e2e         # admin auth over HTTP (real Nest pipeline, no database needed)
pnpm admin <command>  # administrator provisioning — see docs/admin-authentication.md
pnpm db:studio        # Prisma Studio
pnpm infra:down       # stop Docker services
```

## Production notes

- Set real values for `DATABASE_URL`, `BETTER_AUTH_SECRET` (32+ chars) and SMTP details.
- Admin auth needs `ADMIN_AUTH_SECRET` (32+ chars, different from `BETTER_AUTH_SECRET`) and
  `ADMIN_MFA_ENCRYPTION_KEY` (32 random bytes, base64) from your secret manager. Losing the MFA key
  means every admin must re-enroll (`pnpm admin reset-mfa`); rotate it by moving the old value to
  `ADMIN_MFA_ENCRYPTION_KEY_PREVIOUS`.
- Set `TRUST_PROXY` to the hops in front of the API (default `loopback` = the local Next server)
  so rate limiting and audit see real client IPs. Node.js ≥ 24.7 is required (native Argon2id).
- `BETTER_AUTH_URL` and `NEXT_PUBLIC_SITE_URL` must be the public HTTPS origin.
- `AUTH_TRUSTED_ORIGINS` is the comma-separated allow-list for credentialed API calls.
- Run `pnpm db:deploy` (not `db:migrate`) for migrations in CI/deploys.
- The API refuses to boot without `DATABASE_URL`, `BETTER_AUTH_SECRET`, `ADMIN_AUTH_SECRET` and
  `ADMIN_MFA_ENCRYPTION_KEY`, refuses insecure auth defaults when `NODE_ENV=production`, and
  refuses to serve admin auth over plain HTTP in production.
