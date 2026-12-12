/**
 * HTTP integration tests for admin session management (BE-A-AUTH-02).
 *
 * Boots the real Nest pipeline (createNestApp) twice over ONE shared store to
 * stand in for two API instances behind a load balancer, plus a third whose
 * store is down. No database is needed; run with `pnpm --filter api test:e2e`.
 */
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';
import {
  Body,
  Controller,
  Get,
  Module,
  Param,
  Patch,
  UseGuards,
  type INestApplication
} from '@nestjs/common';
import { createNestApp } from '../../framework/bootstrap';
import { AdminAuthController } from './admin-auth.controller';
import type { AdminAuthSettings } from './admin-auth.config';
import {
  AdminOriginGuard,
  AdminPermissionsGuard,
  AdminReauthGuard,
  AdminSessionGuard,
  PassiveAdminActivity,
  RequiresReauth
} from './admin-auth.guards';
import {
  ADMIN_AUTH_ENGINE,
  ADMIN_AUTH_SETTINGS,
  ADMIN_REAUTH_SERVICE,
  ADMIN_SESSION_MANAGER
} from './admin-auth.tokens';
import { AdminReauthController, AdminSessionsController } from './admin-sessions.controller';
import { AdminAuthEngine, defaultAdminAuthConfig, mfaSecretAad } from './core/engine';
import { MemoryAdminAuthStore } from './core/memory-store';
import { PasswordHasher } from './core/password-hasher';
import { AdminReauthService } from './core/reauth';
import { SecretBox } from './core/secret-box';
import { AdminSessionManager } from './core/sessions';
import { Throttle } from './core/throttle';
import { hotp, timeStep } from './core/totp';

const ORIGIN = 'http://localhost:3000';
process.env.AUTH_TRUSTED_ORIGINS = ORIGIN;
process.env.TRUST_PROXY = 'loopback';

const PASSWORD = 'Platform-Ops-Passphrase-77!';
const MIN = 60_000;
const clock = { now: Date.now() };
const now = () => new Date(clock.now);
const store = new MemoryAdminAuthStore();
const box = new SecretBox(randomBytes(32));
const hasher = new PasswordHasher({ memoryKiB: 8192, passes: 1, parallelism: 1 });
const config = defaultAdminAuthConfig({ fingerprintSecret: randomBytes(32).toString('hex') });
const settings: AdminAuthSettings = {
  cookie: { name: 'nabdew_admin_session', secure: false, maxAgeMs: 8 * 3600_000 },
  trustedOrigins: [ORIGIN]
};

/** One "API instance": its own service objects over the shared store. */
function instanceProviders(sessionStore: MemoryAdminAuthStore) {
  const throttle = new Throttle(store, now);
  const engine = new AdminAuthEngine({
    store: sessionStore,
    audit: store,
    throttle,
    hasher,
    secretBox: box,
    config,
    now
  });
  const sessions = new AdminSessionManager({
    store: sessionStore,
    audit: store,
    throttle,
    now,
    policy: {
      sessionIdleMs: config.sessionIdleMs,
      mutationsPerAdmin: { limit: 30, windowMs: 15 * MIN, blockMs: 15 * MIN }
    }
  });
  const reauth = new AdminReauthService({
    store: sessionStore,
    audit: store,
    throttle,
    hasher,
    secretBox: box,
    now,
    policy: {
      factors: ['password', 'totp'],
      challengeTtlMs: 5 * MIN,
      grantTtlMs: 5 * MIN,
      maxAttempts: 5
    },
    limits: {
      startsPerSession: { limit: 20, windowMs: 15 * MIN, blockMs: 15 * MIN },
      failuresPerAdmin: { limit: 5, windowMs: 15 * MIN, blockMs: 15 * MIN }
    }
  });
  return [
    { provide: ADMIN_AUTH_ENGINE, useValue: engine },
    { provide: ADMIN_SESSION_MANAGER, useValue: sessions },
    { provide: ADMIN_REAUTH_SERVICE, useValue: reauth },
    { provide: ADMIN_AUTH_SETTINGS, useValue: settings },
    AdminSessionGuard,
    AdminOriginGuard,
    AdminPermissionsGuard,
    AdminReauthGuard
  ];
}

/** Stand-in for a sensitive business operation, so we can observe whether it ran. */
const executed: string[] = [];

@Controller('admin/probe')
@UseGuards(AdminSessionGuard, AdminPermissionsGuard)
class ProbeController {
  @Get('ping')
  ping() {
    return { ok: true };
  }

  @Get('poll')
  @PassiveAdminActivity()
  poll() {
    return { ok: true };
  }

  @Patch('merchants/:id/status')
  @UseGuards(AdminOriginGuard)
  @RequiresReauth('users.set_status', { resourceParam: 'id' })
  setStatus(@Param('id') id: string, @Body() _body: unknown) {
    executed.push(`users.set_status:${id}`);
    return { ok: true };
  }
}

const controllers = [
  AdminAuthController,
  AdminSessionsController,
  AdminReauthController,
  ProbeController
];

@Module({ controllers, providers: instanceProviders(store) })
class InstanceA {}

@Module({ controllers, providers: instanceProviders(store) })
class InstanceB {}

// Instance whose session store is down: every lookup throws.
const downStore = Object.assign(Object.create(store) as MemoryAdminAuthStore, {
  findSessionByTokenHash: async () => {
    throw new Error('ECONNREFUSED 127.0.0.1:5433');
  }
});
@Module({ controllers, providers: instanceProviders(downStore) })
class InstanceDown {}

const apps: INestApplication[] = [];
const base = { a: '', b: '', down: '' };

async function start(module: new () => unknown): Promise<string> {
  const app = await createNestApp(module as never);
  await app.listen(0, '127.0.0.1');
  apps.push(app);
  return `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
}

before(async () => {
  base.a = await start(InstanceA);
  base.b = await start(InstanceB);
  base.down = await start(InstanceDown);
});

after(async () => {
  for (const app of apps) await app.close();
});

interface CallOptions {
  body?: unknown;
  cookie?: string;
  origin?: string | null;
  ip?: string;
  headers?: Record<string, string>;
  instance?: keyof typeof base;
}

async function call(method: string, path: string, options: CallOptions = {}) {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'x-forwarded-for': options.ip ?? `198.51.100.${Math.floor(Math.random() * 250) + 1}`,
    'user-agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
    ...options.headers
  };
  if (options.origin !== null) headers.origin = options.origin ?? ORIGIN;
  if (options.cookie) headers.cookie = options.cookie;
  const response = await fetch(`${base[options.instance ?? 'a']}/api/v1${path}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  const text = await response.text();
  const json = text ? (JSON.parse(text) as Record<string, any>) : null;
  return { status: response.status, json, setCookie: response.headers.getSetCookie() };
}

function cookieFrom(setCookie: string[]): string {
  const line = setCookie.find((value) => value.startsWith(`${settings.cookie.name}=`));
  assert.ok(line, 'expected a session cookie');
  return line.split(';')[0];
}

async function addAdmin(email: string) {
  const secret = randomBytes(20);
  const admin = store.addAdmin({
    email,
    passwordHash: await hasher.hash(PASSWORD),
    status: 'active',
    mfaEnabled: true
  });
  admin.mfaSecretEnc = box.seal(secret, mfaSecretAad(admin.id));
  const code = () => hotp(secret, timeStep(clock.now));
  const signIn = async () => {
    const login = await call('POST', '/admin/auth/login', { body: { email, password: PASSWORD } });
    assert.equal(login.status, 200, JSON.stringify(login.json));
    const verify = await call('POST', '/admin/auth/mfa/verify', {
      body: { challengeToken: login.json!.challengeToken, code: code() }
    });
    assert.equal(verify.status, 200, JSON.stringify(verify.json));
    clock.now += 30_000;
    return {
      cookie: cookieFrom(verify.setCookie),
      sessionId: verify.json!.admin.session.id as string
    };
  };
  return { admin, code, signIn };
}

/** Reauthenticate over HTTP for one action/resource. */
async function reauthenticate(
  cookie: string,
  code: () => string,
  action: string,
  resourceId?: string
) {
  const started = await call('POST', '/admin/auth/reauthenticate', {
    cookie,
    body: { action, ...(resourceId ? { resourceId } : {}) }
  });
  assert.equal(started.status, 200, JSON.stringify(started.json));
  assert.deepEqual(started.json!.factors, ['password', 'totp']);
  const verified = await call('POST', '/admin/auth/reauthenticate/verify', {
    cookie,
    body: { challengeToken: started.json!.challengeToken, password: PASSWORD, code: code() }
  });
  assert.equal(verified.status, 200, JSON.stringify(verified.json));
  clock.now += 30_000;
  return verified.json!;
}

describe('complete workflow (spec §14.G)', () => {
  test('login → MFA → list → revoke other → reauth → exactly the intended operation', async () => {
    const ops = await addAdmin('ops@nabdew.com');
    // 1–3. Two devices sign in through BE-A-AUTH-01 (password + MFA).
    const laptop = await ops.signIn();
    const phone = await ops.signIn();

    // 4–5. Laptop opens the session page.
    const list = await call('GET', '/admin/auth/sessions', { cookie: laptop.cookie });
    assert.equal(list.status, 200);
    assert.equal(list.json!.currentSessionId, laptop.sessionId);
    assert.deepEqual(
      list.json!.sessions.map((s: { id: string }) => s.id).sort(),
      [laptop.sessionId, phone.sessionId].sort()
    );
    const mine = list.json!.sessions.find((s: { current: boolean }) => s.current);
    assert.equal(mine.id, laptop.sessionId);
    assert.equal(mine.browser, 'Chrome');
    assert.equal(mine.operatingSystem, 'Windows');
    assert.equal(mine.status, 'ACTIVE');
    const raw = JSON.stringify(list.json);
    for (const leak of [
      laptop.cookie.split('=')[1],
      phone.cookie.split('=')[1],
      'tokenHash',
      'passwordHash'
    ]) {
      assert.equal(raw.includes(leak), false);
    }

    // 6. Revoking the phone needs reauthentication bound to the phone's session id.
    const refused = await call('DELETE', `/admin/auth/sessions/${phone.sessionId}`, {
      cookie: laptop.cookie
    });
    assert.equal(refused.status, 403);
    assert.equal(refused.json!.code, 'reauth_required');
    assert.deepEqual(refused.json!.details, {
      action: 'sessions.revoke',
      resourceId: phone.sessionId
    });
    assert.equal(
      (await call('GET', '/admin/probe/ping', { cookie: phone.cookie })).status,
      200,
      'not revoked'
    );

    await reauthenticate(laptop.cookie, ops.code, 'sessions.revoke', phone.sessionId);
    const revoked = await call('DELETE', `/admin/auth/sessions/${phone.sessionId}`, {
      cookie: laptop.cookie
    });
    assert.equal(revoked.status, 200);
    assert.deepEqual(revoked.json, { success: true, revoked: true, currentSessionRevoked: false });

    // 7. The phone is out — on this instance and on the other one.
    for (const instance of ['a', 'b'] as const) {
      const res = await call('GET', '/admin/probe/ping', { cookie: phone.cookie, instance });
      assert.equal(res.status, 401, `instance ${instance}`);
    }

    // 8–10. A sensitive operation runs only after reauth for that exact action + resource.
    const merchant = randomUUID();
    const other = randomUUID();
    const before = await call('PATCH', `/admin/probe/merchants/${merchant}/status`, {
      cookie: laptop.cookie,
      body: {}
    });
    assert.equal(before.status, 403);
    assert.equal(before.json!.code, 'reauth_required');
    assert.equal(executed.length, 0, 'operation must not run without reauth');

    await reauthenticate(laptop.cookie, ops.code, 'users.set_status', merchant);
    const wrongTarget = await call('PATCH', `/admin/probe/merchants/${other}/status`, {
      cookie: laptop.cookie,
      body: {}
    });
    assert.equal(wrongTarget.status, 403, 'grant does not cover another resource');
    const wrongAction = await call('POST', '/admin/auth/sessions/revoke-others', {
      cookie: laptop.cookie
    });
    assert.equal(wrongAction.status, 403, 'grant does not cover another action');

    const ok = await call('PATCH', `/admin/probe/merchants/${merchant}/status`, {
      cookie: laptop.cookie,
      body: {}
    });
    assert.equal(ok.status, 200);
    assert.deepEqual(executed, [`users.set_status:${merchant}`]);
    const again = await call('PATCH', `/admin/probe/merchants/${merchant}/status`, {
      cookie: laptop.cookie,
      body: {}
    });
    assert.equal(again.status, 403, 'grant is single-use');
    assert.equal(executed.length, 1);
  });
});

describe('revocation over HTTP', () => {
  test('revoke-others keeps my session, ends the rest, is repeatable', async () => {
    const ops = await addAdmin('bulk@nabdew.com');
    const keep = await ops.signIn();
    const others = [await ops.signIn(), await ops.signIn()];
    const bystander = await (await addAdmin('bystander@nabdew.com')).signIn();

    await reauthenticate(keep.cookie, ops.code, 'sessions.revoke_others');
    const res = await call('POST', '/admin/auth/sessions/revoke-others', { cookie: keep.cookie });
    assert.equal(res.status, 200);
    assert.deepEqual(res.json, { success: true, revokedCount: 2 });
    for (const s of others)
      assert.equal(
        (await call('GET', '/admin/probe/ping', { cookie: s.cookie, instance: 'b' })).status,
        401
      );
    assert.equal((await call('GET', '/admin/probe/ping', { cookie: keep.cookie })).status, 200);
    assert.equal(
      (await call('GET', '/admin/probe/ping', { cookie: bystander.cookie })).status,
      200
    );

    await reauthenticate(keep.cookie, ops.code, 'sessions.revoke_others');
    const repeat = await call('POST', '/admin/auth/sessions/revoke-others', {
      cookie: keep.cookie
    });
    assert.deepEqual(repeat.json, { success: true, revokedCount: 0 });
  });

  test("another admin's session id → same 404 as an unknown id; repeats are idempotent", async () => {
    const alice = await addAdmin('alice@nabdew.com');
    const bob = await addAdmin('bob@nabdew.com');
    const a = await alice.signIn();
    const b = await bob.signIn();

    await reauthenticate(a.cookie, alice.code, 'sessions.revoke', b.sessionId);
    const foreign = await call('DELETE', `/admin/auth/sessions/${b.sessionId}`, {
      cookie: a.cookie
    });
    const fakeId = randomUUID();
    await reauthenticate(a.cookie, alice.code, 'sessions.revoke', fakeId);
    const unknown = await call('DELETE', `/admin/auth/sessions/${fakeId}`, { cookie: a.cookie });
    assert.equal(foreign.status, 404);
    assert.deepEqual({ ...foreign.json, path: null }, { ...unknown.json, path: null });
    assert.equal(
      (await call('GET', '/admin/probe/ping', { cookie: b.cookie })).status,
      200,
      "bob's session untouched"
    );

    const a2 = await alice.signIn();
    await reauthenticate(a.cookie, alice.code, 'sessions.revoke', a2.sessionId);
    assert.equal(
      (await call('DELETE', `/admin/auth/sessions/${a2.sessionId}`, { cookie: a.cookie })).json!
        .revoked,
      true
    );
    await reauthenticate(a.cookie, alice.code, 'sessions.revoke', a2.sessionId);
    const repeat = await call('DELETE', `/admin/auth/sessions/${a2.sessionId}`, {
      cookie: a.cookie
    });
    assert.equal(repeat.status, 200);
    assert.equal(repeat.json!.revoked, false);
  });

  test('revoking my current session needs no reauth, clears the cookie and logs me out', async () => {
    const ops = await addAdmin('self@nabdew.com');
    const s = await ops.signIn();
    const res = await call('DELETE', `/admin/auth/sessions/${s.sessionId}`, { cookie: s.cookie });
    assert.equal(res.status, 200);
    assert.deepEqual(res.json, { success: true, revoked: true, currentSessionRevoked: true });
    assert.ok(res.setCookie.some((c) => c.startsWith(`${settings.cookie.name}=;`)));
    assert.equal((await call('GET', '/admin/auth/me', { cookie: s.cookie })).status, 401);
  });

  test('logout revokes server-side; the old cookie cannot be replayed on any instance', async () => {
    const ops = await addAdmin('logout@nabdew.com');
    const s = await ops.signIn();
    assert.equal((await call('POST', '/admin/auth/logout', { cookie: s.cookie })).status, 204);
    for (const instance of ['a', 'b'] as const) {
      assert.equal(
        (await call('GET', '/admin/auth/sessions', { cookie: s.cookie, instance })).status,
        401
      );
    }
  });
});

describe('reauthentication over HTTP', () => {
  test('failed reauth → 403 reauth_failed, the session stays alive, nothing executes', async () => {
    const ops = await addAdmin('reauthfail@nabdew.com');
    const s = await ops.signIn();
    const started = await call('POST', '/admin/auth/reauthenticate', {
      cookie: s.cookie,
      body: { action: 'sessions.revoke_others' }
    });
    const bad = await call('POST', '/admin/auth/reauthenticate/verify', {
      cookie: s.cookie,
      body: {
        challengeToken: started.json!.challengeToken,
        password: 'Wrong-Pass-123!',
        code: ops.code()
      }
    });
    assert.equal(bad.status, 403);
    assert.equal(bad.json!.code, 'reauth_failed');
    assert.equal((await call('GET', '/admin/probe/ping', { cookie: s.cookie })).status, 200);
    const op = await call('POST', '/admin/auth/sessions/revoke-others', { cookie: s.cookie });
    assert.equal(op.json!.code, 'reauth_required');
  });

  test('a challenge started on one session is useless on another', async () => {
    const ops = await addAdmin('transfer@nabdew.com');
    const a = await ops.signIn();
    const b = await ops.signIn();
    const started = await call('POST', '/admin/auth/reauthenticate', {
      cookie: a.cookie,
      body: { action: 'sessions.revoke_others' }
    });
    const stolen = await call('POST', '/admin/auth/reauthenticate/verify', {
      cookie: b.cookie,
      body: { challengeToken: started.json!.challengeToken, password: PASSWORD, code: ops.code() }
    });
    assert.equal(stolen.status, 403);
    assert.equal(stolen.json!.code, 'invalid_reauth_challenge');
  });

  test('unknown actions and privilege fields are rejected by validation', async () => {
    const ops = await addAdmin('validation@nabdew.com');
    const s = await ops.signIn();
    assert.equal(
      (
        await call('POST', '/admin/auth/reauthenticate', {
          cookie: s.cookie,
          body: { action: 'everything' }
        })
      ).status,
      400
    );
    assert.equal(
      (
        await call('POST', '/admin/auth/reauthenticate', {
          cookie: s.cookie,
          body: { action: 'sessions.revoke_others', adminId: randomUUID() }
        })
      ).status,
      400
    );
  });
});

describe('idle policy and isolation', () => {
  test('polling marked passive does not keep a session alive', async () => {
    const ops = await addAdmin('poll@nabdew.com');
    const s = await ops.signIn();
    // Session was last active at sign-in; 5 polls take us to +25.5 min.
    for (let i = 0; i < 5; i += 1) {
      clock.now += 5 * MIN;
      const route = i % 2 ? '/admin/probe/poll' : '/admin/probe/ping';
      const res = await call('GET', route, {
        cookie: s.cookie,
        headers: i % 2 ? {} : { 'x-admin-activity': 'passive' }
      });
      assert.equal(res.status, 200);
    }
    clock.now += 6 * MIN; // 31.5 min since the last qualifying activity
    const expired = await call('GET', '/admin/probe/ping', { cookie: s.cookie });
    assert.equal(expired.status, 401);
    assert.equal(expired.json!.code, 'session_expired');
  });

  test('session APIs reject unauthenticated callers and merchant cookies', async () => {
    const merchant = `better-auth.session_token=${randomUUID()}.${randomBytes(16).toString('hex')}`;
    for (const [method, path] of [
      ['GET', '/admin/auth/sessions'],
      ['DELETE', `/admin/auth/sessions/${randomUUID()}`],
      ['POST', '/admin/auth/sessions/revoke-others'],
      ['POST', '/admin/auth/reauthenticate']
    ] as const) {
      assert.equal((await call(method, path)).status, 401, `${method} ${path} anonymous`);
      assert.equal(
        (await call(method, path, { cookie: merchant, body: {} })).status,
        401,
        `${method} ${path} merchant`
      );
    }
  });

  test('state-changing session routes enforce the Origin allow-list (CSRF)', async () => {
    const ops = await addAdmin('csrf@nabdew.com');
    const s = await ops.signIn();
    const evil = { cookie: s.cookie, origin: 'https://evil.example' };
    assert.equal((await call('POST', '/admin/auth/sessions/revoke-others', evil)).status, 403);
    assert.equal((await call('DELETE', `/admin/auth/sessions/${s.sessionId}`, evil)).status, 403);
    assert.equal(
      (
        await call('POST', '/admin/auth/reauthenticate', {
          ...evil,
          body: { action: 'sessions.revoke_others' }
        })
      ).status,
      403
    );
    assert.equal(
      (await call('GET', '/admin/probe/ping', { cookie: s.cookie })).status,
      200,
      'nothing was revoked'
    );
  });
});

describe('dependency failure', () => {
  test('if session storage is unreachable, privileged requests get 503 — never accepted', async () => {
    const ops = await addAdmin('down@nabdew.com');
    const s = await ops.signIn();
    const res = await call('GET', '/admin/auth/sessions', { cookie: s.cookie, instance: 'down' });
    assert.equal(res.status, 503);
    assert.equal(res.json!.code, 'auth_unavailable');
    assert.equal(
      JSON.stringify(res.json).includes('ECONNREFUSED'),
      false,
      'no internal detail leaked'
    );
    assert.equal(res.setCookie.length, 0, 'cookie kept: the session may still be valid');
    assert.equal(
      (await call('GET', '/admin/probe/ping', { cookie: s.cookie, instance: 'down' })).status,
      503
    );
  });
});
