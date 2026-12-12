/**
 * HTTP integration tests for admin authentication.
 *
 * Boots the real Nest pipeline (createNestApp: validation, error filter, cookie
 * parser, body limits, trust proxy, CORS) with the real controller and guards,
 * backed by the in-memory store so no database is required.
 *
 * Needs decorator metadata, so it runs from tsc output: `pnpm --filter api test:e2e`.
 */
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';
import { Controller, Get, Module, Patch, UseGuards, type INestApplication } from '@nestjs/common';
import { createNestApp } from '../../framework/bootstrap';
import { AdminAuthController } from './admin-auth.controller';
import type { AdminAuthSettings } from './admin-auth.config';
import {
  AdminOriginGuard,
  AdminPermissionsGuard,
  AdminSessionGuard,
  RequireAdminPermissions
} from './admin-auth.guards';
import { ADMIN_AUTH_ENGINE, ADMIN_AUTH_SETTINGS } from './admin-auth.tokens';
import { AdminAuthEngine, defaultAdminAuthConfig, mfaSecretAad } from './core/engine';
import { MemoryAdminAuthStore } from './core/memory-store';
import { PasswordHasher } from './core/password-hasher';
import { SecretBox } from './core/secret-box';
import { Throttle } from './core/throttle';
import { base32Decode, hotp, timeStep } from './core/totp';

const ORIGIN = 'http://localhost:3000';
process.env.AUTH_TRUSTED_ORIGINS = ORIGIN;
process.env.TRUST_PROXY = 'loopback';

const PASSWORD = 'Platform-Ops-Passphrase-77!';
const clock = { now: Date.now() };
const store = new MemoryAdminAuthStore();
const box = new SecretBox(randomBytes(32));
const hasher = new PasswordHasher({ memoryKiB: 8192, passes: 1, parallelism: 1 });
const engine = new AdminAuthEngine({
  store,
  audit: store,
  throttle: new Throttle(store, () => new Date(clock.now)),
  hasher,
  secretBox: box,
  config: defaultAdminAuthConfig({ fingerprintSecret: randomBytes(32).toString('hex') }),
  now: () => new Date(clock.now)
});
const settings: AdminAuthSettings = {
  cookie: { name: 'nabdew_admin_session', secure: false, maxAgeMs: 8 * 3600_000 },
  trustedOrigins: [ORIGIN]
};

@Controller('admin/probe')
@UseGuards(AdminSessionGuard, AdminPermissionsGuard)
class ProbeController {
  @Get('read')
  @RequireAdminPermissions('users:read')
  read() {
    return { ok: true };
  }

  @Patch('manage')
  @UseGuards(AdminOriginGuard)
  @RequireAdminPermissions('admins:manage')
  manage() {
    return { ok: true };
  }
}

@Module({
  controllers: [AdminAuthController, ProbeController],
  providers: [
    { provide: ADMIN_AUTH_ENGINE, useValue: engine },
    { provide: ADMIN_AUTH_SETTINGS, useValue: settings },
    AdminSessionGuard,
    AdminOriginGuard,
    AdminPermissionsGuard
  ]
})
class TestAppModule {}

let app: INestApplication;
let base = '';
const captured: string[] = [];
const originals = { log: console.log, warn: console.warn, error: console.error };

interface CallOptions {
  body?: unknown;
  rawBody?: string;
  cookie?: string;
  origin?: string | null;
  ip?: string;
}

async function call(method: string, path: string, options: CallOptions = {}) {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'x-forwarded-for': options.ip ?? `198.51.100.${Math.floor(Math.random() * 250) + 1}`
  };
  if (options.origin !== null) headers.origin = options.origin ?? ORIGIN;
  if (options.cookie) headers.cookie = options.cookie;
  const response = await fetch(`${base}/api/v1${path}`, {
    method,
    headers,
    body: options.rawBody ?? (options.body === undefined ? undefined : JSON.stringify(options.body))
  });
  const text = await response.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return {
    status: response.status,
    json,
    headers: response.headers,
    setCookie: response.headers.getSetCookie()
  };
}

function sessionCookie(setCookie: string[]): string | null {
  const line = setCookie.find((value) => value.startsWith(`${settings.cookie.name}=`));
  if (!line) return null;
  const value = line.split(';')[0].slice(settings.cookie.name.length + 1);
  return value ? `${settings.cookie.name}=${value}` : null;
}

function addAdmin(
  email: string,
  overrides: Partial<Parameters<MemoryAdminAuthStore['addAdmin']>[0]> = {}
) {
  const secret = randomBytes(20);
  return hasher.hash(PASSWORD).then((passwordHash) => {
    const admin = store.addAdmin({
      email,
      passwordHash,
      status: 'active',
      mfaEnabled: true,
      ...overrides
    });
    if (admin.status === 'active') admin.mfaSecretEnc = box.seal(secret, mfaSecretAad(admin.id));
    return { admin, code: (offset = 0) => hotp(secret, timeStep(clock.now) + offset) };
  });
}

async function signIn(email: string, code: () => string) {
  const login = await call('POST', '/admin/auth/login', { body: { email, password: PASSWORD } });
  assert.equal(login.status, 200, JSON.stringify(login.json));
  const verify = await call('POST', '/admin/auth/mfa/verify', {
    body: { challengeToken: login.json!.challengeToken, code: code() }
  });
  assert.equal(verify.status, 200, JSON.stringify(verify.json));
  clock.now += 31_000; // move past the TOTP step so the next sign-in has a fresh code
  return { login, verify, cookie: sessionCookie(verify.setCookie)! };
}

before(async () => {
  // Capture application logging (shared/logger writes through console.*).
  // process.stdout itself is left alone: `node --test` reports through it.
  const capture = (...args: unknown[]) => void captured.push(args.map(String).join(' '));
  console.log = capture;
  console.warn = capture;
  console.error = capture;

  app = await createNestApp(TestAppModule);
  await app.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
});

after(async () => {
  await app?.close();
  console.log = originals.log;
  console.warn = originals.warn;
  console.error = originals.error;
});

describe('POST /admin/auth/login', () => {
  test('valid credentials → 200 MFA challenge, no cookie, no session', async () => {
    await addAdmin('login@nabdew.com');
    const sessionsBefore = store.sessions.size;
    const res = await call('POST', '/admin/auth/login', {
      body: { email: 'Login@Nabdew.com', password: PASSWORD }
    });
    assert.equal(res.status, 200);
    assert.equal(res.json!.mfaRequired, true);
    assert.equal(res.json!.step, 'verify');
    assert.match(String(res.json!.challengeToken), /^[A-Za-z0-9_-]{43}$/);
    assert.equal(res.setCookie.length, 0, 'no cookie before MFA');
    assert.equal(store.sessions.size, sessionsBefore, 'no session before MFA');
    assert.equal(res.headers.get('cache-control'), 'no-store');
  });

  test('wrong password and unknown email produce the same 401 body', async () => {
    await addAdmin('enum@nabdew.com');
    const wrong = await call('POST', '/admin/auth/login', {
      body: { email: 'enum@nabdew.com', password: 'Wrong-Pass-123!' }
    });
    const ghost = await call('POST', '/admin/auth/login', {
      body: { email: 'ghost@nabdew.com', password: PASSWORD }
    });
    assert.equal(wrong.status, 401);
    assert.equal(ghost.status, 401);
    assert.deepEqual({ ...wrong.json, path: null }, { ...ghost.json, path: null });
    assert.equal(wrong.json!.code, 'invalid_credentials');
  });

  test('suspended and disabled admins get the generic 401', async () => {
    await addAdmin('suspended@nabdew.com', { status: 'suspended' });
    await addAdmin('disabled@nabdew.com', { status: 'disabled' });
    for (const email of ['suspended@nabdew.com', 'disabled@nabdew.com']) {
      const res = await call('POST', '/admin/auth/login', { body: { email, password: PASSWORD } });
      assert.equal(res.status, 401);
      assert.equal(res.json!.code, 'invalid_credentials');
    }
  });

  test('client-supplied privilege fields are rejected, not ignored', async () => {
    const res = await call('POST', '/admin/auth/login', {
      body: {
        email: 'login@nabdew.com',
        password: PASSWORD,
        role: 'super_admin',
        mfaVerified: true
      }
    });
    assert.equal(res.status, 400);
  });

  test('missing or malformed credentials → 400', async () => {
    for (const body of [
      {},
      { email: 'not-an-email', password: 'x' },
      { email: 'a@b.co' },
      { email: 'a@b.co', password: 'x'.repeat(200) }
    ]) {
      const res = await call('POST', '/admin/auth/login', { body });
      assert.equal(res.status, 400, JSON.stringify(body));
    }
  });

  test('oversized request bodies are refused', async () => {
    const res = await call('POST', '/admin/auth/login', {
      rawBody: JSON.stringify({ email: 'a@b.co', password: 'x'.repeat(100_000) })
    });
    assert.equal(res.status, 413);
  });

  test('repeated failures → 429 with Retry-After', async () => {
    await addAdmin('brute@nabdew.com');
    const ip = '203.0.113.50';
    for (let i = 0; i < 5; i += 1) {
      const res = await call('POST', '/admin/auth/login', {
        ip,
        body: { email: 'brute@nabdew.com', password: 'Wrong-Pass-123!' }
      });
      assert.equal(res.status, 401);
    }
    const blocked = await call('POST', '/admin/auth/login', {
      ip,
      body: { email: 'brute@nabdew.com', password: PASSWORD }
    });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.json!.code, 'rate_limited');
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);
  });

  test('CSRF: missing or foreign Origin is refused', async () => {
    const none = await call('POST', '/admin/auth/login', {
      origin: null,
      body: { email: 'login@nabdew.com', password: PASSWORD }
    });
    const evil = await call('POST', '/admin/auth/login', {
      origin: 'https://evil.example',
      body: { email: 'login@nabdew.com', password: PASSWORD }
    });
    assert.equal(none.status, 403);
    assert.equal(evil.status, 403);
    assert.equal(evil.json!.code, 'invalid_origin');
  });
});

describe('MFA → session', () => {
  test('full flow: login → verify → me → protected route → logout', async () => {
    const { code } = await addAdmin('flow@nabdew.com');
    const login = await call('POST', '/admin/auth/login', {
      body: { email: 'flow@nabdew.com', password: PASSWORD }
    });

    const beforeMfa = await call('GET', '/admin/probe/read');
    assert.equal(beforeMfa.status, 401);

    const verify = await call('POST', '/admin/auth/mfa/verify', {
      body: { challengeToken: login.json!.challengeToken, code: code() }
    });
    assert.equal(verify.status, 200);
    const line = verify.setCookie.find((c) => c.startsWith(settings.cookie.name))!;
    assert.match(line, /HttpOnly/i);
    assert.match(line, /SameSite=Strict/i);
    assert.match(line, /Path=\//i);
    assert.match(line, /Max-Age=28800/i);
    const cookie = sessionCookie(verify.setCookie)!;
    assert.equal(
      JSON.stringify(verify.json).includes(cookie.split('=')[1]),
      false,
      'token not in body'
    );

    const me = await call('GET', '/admin/auth/me', { cookie });
    assert.equal(me.status, 200);
    assert.equal(me.json!.email, 'flow@nabdew.com');
    assert.deepEqual(Object.keys(me.json!).sort(), [
      'email',
      'id',
      'mfaEnabled',
      'name',
      'permissions',
      'role',
      'session'
    ]);
    const serialized = JSON.stringify(me.json);
    for (const forbidden of ['passwordHash', 'mfaSecret', 'tokenHash', 'argon2', 'v1.']) {
      assert.equal(serialized.includes(forbidden), false, `me leaked ${forbidden}`);
    }

    assert.equal((await call('GET', '/admin/probe/read', { cookie })).status, 200);

    const logout = await call('POST', '/admin/auth/logout', { cookie });
    assert.equal(logout.status, 204);
    assert.ok(
      logout.setCookie.some((c) => c.startsWith(`${settings.cookie.name}=;`)),
      'cookie cleared'
    );
    const afterLogout = await call('GET', '/admin/auth/me', { cookie });
    assert.equal(afterLogout.status, 401);
    assert.equal(afterLogout.json!.code, 'unauthenticated');
  });

  test('invalid code → 401, no cookie', async () => {
    const { code } = await addAdmin('badcode@nabdew.com');
    const login = await call('POST', '/admin/auth/login', {
      body: { email: 'badcode@nabdew.com', password: PASSWORD }
    });
    const res = await call('POST', '/admin/auth/mfa/verify', {
      body: {
        challengeToken: login.json!.challengeToken,
        code: code() === '000000' ? '111111' : '000000'
      }
    });
    assert.equal(res.status, 401);
    assert.equal(res.json!.code, 'invalid_mfa_code');
    assert.equal(sessionCookie(res.setCookie), null);
  });

  test('reused and expired challenges → 401 invalid_challenge', async () => {
    const { code } = await addAdmin('reuse@nabdew.com');
    const { login } = await signIn('reuse@nabdew.com', code);
    const reused = await call('POST', '/admin/auth/mfa/verify', {
      body: { challengeToken: login.json!.challengeToken, code: code() }
    });
    assert.equal(reused.status, 401);
    assert.equal(reused.json!.code, 'invalid_challenge');

    const fresh = await call('POST', '/admin/auth/login', {
      body: { email: 'reuse@nabdew.com', password: PASSWORD }
    });
    clock.now += 5 * 60_000 + 1000;
    const expired = await call('POST', '/admin/auth/mfa/verify', {
      body: { challengeToken: fresh.json!.challengeToken, code: code() }
    });
    assert.equal(expired.status, 401);
    assert.equal(expired.json!.code, 'invalid_challenge');
  });

  test('a challenge token presented as a session cookie grants nothing', async () => {
    await addAdmin('challengecookie@nabdew.com');
    const login = await call('POST', '/admin/auth/login', {
      body: { email: 'challengecookie@nabdew.com', password: PASSWORD }
    });
    const res = await call('GET', '/admin/probe/read', {
      cookie: `${settings.cookie.name}=${login.json!.challengeToken}`
    });
    assert.equal(res.status, 401);
  });

  test('repeated MFA failures → 429', async () => {
    const { code } = await addAdmin('mfabrute@nabdew.com');
    const wrong = code() === '000000' ? '111111' : '000000';
    const login = await call('POST', '/admin/auth/login', {
      body: { email: 'mfabrute@nabdew.com', password: PASSWORD }
    });
    for (let i = 0; i < 5; i += 1) {
      await call('POST', '/admin/auth/mfa/verify', {
        body: { challengeToken: login.json!.challengeToken, code: wrong }
      });
    }
    const again = await call('POST', '/admin/auth/login', {
      body: { email: 'mfabrute@nabdew.com', password: PASSWORD }
    });
    const res = await call('POST', '/admin/auth/mfa/verify', {
      body: { challengeToken: again.json!.challengeToken, code: code() }
    });
    assert.equal(res.status, 429);
  });

  test('session fixation: a planted cookie value is replaced, never adopted', async () => {
    const { code } = await addAdmin('fixation@nabdew.com');
    const planted = `${settings.cookie.name}=${randomBytes(32).toString('base64url')}`;
    const login = await call('POST', '/admin/auth/login', {
      cookie: planted,
      body: { email: 'fixation@nabdew.com', password: PASSWORD }
    });
    const verify = await call('POST', '/admin/auth/mfa/verify', {
      cookie: planted,
      body: { challengeToken: login.json!.challengeToken, code: code() }
    });
    assert.equal(verify.status, 200);
    assert.notEqual(sessionCookie(verify.setCookie), planted);
    assert.equal((await call('GET', '/admin/auth/me', { cookie: planted })).status, 401);
    clock.now += 31_000;
  });

  test('expired session → 401 session_expired and the cookie is cleared', async () => {
    const { code } = await addAdmin('idle@nabdew.com');
    const { cookie } = await signIn('idle@nabdew.com', code);
    clock.now += 31 * 60_000;
    const res = await call('GET', '/admin/auth/me', { cookie });
    assert.equal(res.status, 401);
    assert.equal(res.json!.code, 'session_expired');
    assert.ok(res.setCookie.some((c) => c.startsWith(`${settings.cookie.name}=;`)));
  });

  test('permissions are enforced server-side from the provisioned role', async () => {
    const { code } = await addAdmin('support@nabdew.com', { role: 'support' });
    const { cookie } = await signIn('support@nabdew.com', code);
    assert.equal((await call('GET', '/admin/probe/read', { cookie })).status, 200);
    const denied = await call('PATCH', '/admin/probe/manage', { cookie, body: {} });
    assert.equal(denied.status, 403);
    assert.equal(denied.json!.code, 'forbidden');
  });

  test('state-changing admin routes require a trusted Origin even with a valid session', async () => {
    const { code } = await addAdmin('super@nabdew.com', { role: 'super_admin' });
    const { cookie } = await signIn('super@nabdew.com', code);
    assert.equal((await call('PATCH', '/admin/probe/manage', { cookie, body: {} })).status, 200);
    assert.equal(
      (
        await call('PATCH', '/admin/probe/manage', {
          cookie,
          body: {},
          origin: 'https://evil.example'
        })
      ).status,
      403
    );
    assert.equal(
      (await call('POST', '/admin/auth/logout', { cookie, origin: 'https://evil.example' })).status,
      403
    );
  });
});

describe('mandatory enrollment over HTTP', () => {
  test('pending admin: login → enrollment → first code → session', async () => {
    const passwordHash = await hasher.hash(PASSWORD);
    store.addAdmin({
      email: 'pending@nabdew.com',
      passwordHash,
      status: 'pending_mfa',
      mfaEnrollmentExpiresAt: new Date(clock.now + 72 * 3600_000)
    });
    const login = await call('POST', '/admin/auth/login', {
      body: { email: 'pending@nabdew.com', password: PASSWORD }
    });
    assert.equal(login.json!.step, 'enroll');
    assert.equal((await call('GET', '/admin/probe/read')).status, 401);

    const verifyInstead = await call('POST', '/admin/auth/mfa/verify', {
      body: { challengeToken: login.json!.challengeToken, code: '123456' }
    });
    assert.equal(verifyInstead.status, 401, 'enrollment cannot be skipped via /mfa/verify');

    const relogin = await call('POST', '/admin/auth/login', {
      body: { email: 'pending@nabdew.com', password: PASSWORD }
    });
    const enrollment = await call('POST', '/admin/auth/mfa/enrollment', {
      body: { challengeToken: relogin.json!.challengeToken }
    });
    assert.equal(enrollment.status, 200);
    assert.equal(enrollment.headers.get('cache-control'), 'no-store');
    assert.match(String(enrollment.json!.otpauthUri), /^otpauth:\/\/totp\//);
    assert.equal(sessionCookie(enrollment.setCookie), null);

    const secret = base32Decode(String(enrollment.json!.secret));
    const done = await call('POST', '/admin/auth/mfa/enrollment/verify', {
      body: {
        challengeToken: relogin.json!.challengeToken,
        code: hotp(secret, timeStep(clock.now))
      }
    });
    assert.equal(done.status, 200);
    const cookie = sessionCookie(done.setCookie)!;
    const me = await call('GET', '/admin/auth/me', { cookie });
    assert.equal(me.json!.mfaEnabled, true);
    assert.equal(JSON.stringify(me.json).includes(String(enrollment.json!.secret)), false);
    clock.now += 31_000;
  });
});

describe('separation from merchant authentication', () => {
  test('there is no admin registration route', async () => {
    for (const path of [
      '/admin/auth/register',
      '/admin/auth/signup',
      '/admin/auth/sign-up',
      '/admin/register',
      '/admin/accounts'
    ]) {
      const res = await call('POST', path, {
        body: { email: 'x@nabdew.com', password: PASSWORD, name: 'X', role: 'super_admin' }
      });
      assert.equal(res.status, 404, path);
    }
    assert.equal(await store.findAdminByEmail('x@nabdew.com'), null);
  });

  test('a merchant Better Auth session cookie is not an admin session', async () => {
    const merchant =
      'better-auth.session_token=' + randomUUID() + '.' + randomBytes(16).toString('hex');
    for (const path of ['/admin/auth/me', '/admin/probe/read']) {
      const res = await call('GET', path, { cookie: merchant });
      assert.equal(res.status, 401, path);
    }
  });

  test('unauthenticated requests to protected admin routes → 401', async () => {
    assert.equal((await call('GET', '/admin/auth/me')).status, 401);
    assert.equal(
      (await call('GET', '/admin/probe/read', { cookie: `${settings.cookie.name}=garbage` }))
        .status,
      401
    );
  });
});

describe('secrets never reach logs', () => {
  test('no password, session or challenge secret was written to the application log', () => {
    const output = captured.join('\n');
    assert.equal(output.includes(PASSWORD), false, 'password logged');
    assert.equal(output.includes('Wrong-Pass-123!'), false, 'attempted password logged');
    for (const session of store.sessions.values()) {
      assert.equal(output.includes(session.tokenHash), false);
    }
    for (const entry of store.auditLog) {
      assert.equal('code' in entry || 'password' in entry, false);
    }
  });
});
