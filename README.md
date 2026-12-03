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
pnpm db:seed      # admin@nabdew.local and demo@nabdew.local
pnpm dev          # web :3000 · api :3001
```

Open <http://localhost:3000>. Verification and password-reset mail lands in
<http://localhost:8026>.

### Seeded accounts

| Role    | Email                | Password          |
| ------- | -------------------- | ----------------- |
| Admin   | `admin@nabdew.local` | `NabdewAdmin!2026` |
| Member  | `demo@nabdew.local`  | `NabdewDemo!2026`  |

Both are pre-verified. New sign-ups must click the link in Mailpit before they can sign in.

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

## Layout

```
apps/
  api/
    prisma/            schema, migrations, seed
    shared/            database, auth, mail, env, password policy, ids
    src/
      framework/       Nest bootstrap, guards, decorators, error filter
      modules/health/  liveness + database probe
      modules/users/   profile, admin list/stats/update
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
| GET    | `/api/v1/users`       | admin  | search/filter/paginate accounts      |
| GET    | `/api/v1/users/stats` | admin  | account counters                     |
| PATCH  | `/api/v1/users/:id`   | admin  | change role or activation            |

## Commands

```bash
pnpm dev              # both apps
pnpm typecheck        # both apps
pnpm lint             # both apps
pnpm build            # both apps
pnpm test             # policy + form validation unit tests
pnpm db:studio        # Prisma Studio
pnpm infra:down       # stop Docker services
```

## Production notes

- Set real values for `DATABASE_URL`, `BETTER_AUTH_SECRET` (32+ chars) and SMTP details.
- `BETTER_AUTH_URL` and `NEXT_PUBLIC_SITE_URL` must be the public HTTPS origin.
- `AUTH_TRUSTED_ORIGINS` is the comma-separated allow-list for credentialed API calls.
- Run `pnpm db:deploy` (not `db:migrate`) for migrations in CI/deploys.
- The API refuses to boot without `DATABASE_URL` and `BETTER_AUTH_SECRET`, and refuses insecure
  auth defaults when `NODE_ENV=production`.
