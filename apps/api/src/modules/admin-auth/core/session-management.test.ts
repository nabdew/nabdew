import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test, { describe } from 'node:test';
import {
  AdminAuthEngine,
  defaultAdminAuthConfig,
  mfaSecretAad,
  type AdminPrincipal
} from './engine';
import { AdminAuthError } from './errors';
import { MemoryAdminAuthStore } from './memory-store';
import { PasswordHasher } from './password-hasher';
import { AdminReauthService } from './reauth';
import { SecretBox } from './secret-box';
import { parseReauthFactors } from './sensitive-actions';
import { AdminSessionManager, sessionStatus } from './sessions';
import { Throttle } from './throttle';
import { hotp, timeStep } from './totp';
import type { RequestContext } from './types';

const PASSWORD = 'Ops-Admin-Passphrase-42!';
const MIN = 60_000;
const hasher = new PasswordHasher({ memoryKiB: 8192, passes: 1, parallelism: 1 });
const passwordHash = hasher.hash(PASSWORD);
const ctx = (n = 1): RequestContext => ({
  ip: `203.0.113.${n}`,
  userAgent:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15'
});

async function harness() {
  const clock = { now: Date.UTC(2026, 11, 12, 9, 0, 5) };
  const now = () => new Date(clock.now);
  const store = new MemoryAdminAuthStore();
  const box = new SecretBox(randomBytes(32));
  const throttle = new Throttle(store, now);
  const config = defaultAdminAuthConfig({ fingerprintSecret: randomBytes(32).toString('hex') });
  const makeEngine = () =>
    new AdminAuthEngine({ store, audit: store, throttle, hasher, secretBox: box, config, now });
  const engine = makeEngine();
  const sessions = new AdminSessionManager({
    store,
    audit: store,
    throttle,
    now,
    policy: {
      sessionIdleMs: config.sessionIdleMs,
      mutationsPerAdmin: { limit: 30, windowMs: 15 * MIN, blockMs: 15 * MIN }
    }
  });
  const reauth = new AdminReauthService({
    store,
    audit: store,
    throttle,
    hasher,
    secretBox: box,
    now,
    policy: {
      factors: parseReauthFactors(undefined),
      challengeTtlMs: 5 * MIN,
      grantTtlMs: 5 * MIN,
      maxAttempts: 5
    },
    limits: {
      startsPerSession: { limit: 20, windowMs: 15 * MIN, blockMs: 15 * MIN },
      failuresPerAdmin: { limit: 5, windowMs: 15 * MIN, blockMs: 15 * MIN }
    }
  });

  const hash = await passwordHash;
  async function admin(email: string) {
    const secret = randomBytes(20);
    const record = store.addAdmin({
      email,
      passwordHash: hash,
      status: 'active',
      mfaEnabled: true
    });
    record.mfaSecretEnc = box.seal(secret, mfaSecretAad(record.id));
    const code = () => hotp(secret, timeStep(clock.now));
    const signIn = async (n = 1) => {
      const login = await engine.login({ email, password: PASSWORD }, ctx(n));
      const issued = await engine.verifyMfa(
        { challengeToken: login.challengeToken, code: code() },
        ctx(n)
      );
      clock.now += 30_000; // next TOTP step for the next sign-in
      return {
        token: issued.sessionToken,
        principal: await engine.authenticate(issued.sessionToken, ctx(n))
      };
    };
    return { record, code, signIn };
  }
  return { clock, store, engine, makeEngine, sessions, reauth, admin };
}

async function rejects(promise: Promise<unknown>, code: AdminAuthError['code']) {
  await assert.rejects(promise, (error: unknown) => {
    assert.ok(error instanceof AdminAuthError, `expected AdminAuthError, got ${String(error)}`);
    assert.equal(error.code, code);
    return true;
  });
}

/** Reauthenticate for exactly one action/resource with the current factors. */
async function stepUp(
  h: Awaited<ReturnType<typeof harness>>,
  principal: AdminPrincipal,
  code: () => string,
  action: string,
  resourceId?: string
) {
  const started = await h.reauth.start(principal, { action, resourceId }, ctx());
  const grant = await h.reauth.verify(
    principal,
    { challengeToken: started.challengeToken, password: PASSWORD, code: code() },
    ctx()
  );
  h.clock.now += 30_000;
  return grant;
}

describe('session listing', () => {
  test('lists only my active sessions and marks the current one', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const bob = await h.admin('bob@nabdew.com');
    const a1 = await alice.signIn(1);
    const a2 = await alice.signIn(2);
    const a3 = await alice.signIn(3);
    await bob.signIn(9);
    await h.engine.logout(a3.token, ctx(3));

    const current = await h.engine.authenticate(a2.token, ctx(2));
    const list = await h.sessions.list(current);
    assert.equal(list.currentSessionId, a2.principal.session.id);
    assert.deepEqual(
      list.sessions.map((s) => s.id).sort(),
      [a1.principal.session.id, a2.principal.session.id].sort()
    );
    assert.equal(list.sessions[0].current, true, 'current session sorted first');
    assert.equal(list.sessions.filter((s) => s.current).length, 1);
    for (const s of list.sessions) {
      assert.equal(s.status, 'ACTIVE');
      assert.equal(s.browser, 'Safari');
      assert.equal(s.operatingSystem, 'macOS');
      assert.equal(s.device, 'Desktop');
      assert.equal(s.location, null);
    }
    const serialized = JSON.stringify(list);
    for (const secret of [a1.token, a2.token, 'tokenHash', 'passwordHash', 'mfaSecret']) {
      assert.equal(serialized.includes(secret), false, `listing leaked ${secret.slice(0, 8)}`);
    }
  });

  test('expired and idle sessions are excluded even before any cleanup ran', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const old = await alice.signIn(1);
    h.clock.now += 20 * MIN;
    const fresh = await alice.signIn(2);
    h.clock.now += 11 * MIN; // `old` is now idle for 31 minutes; nothing touched it
    const list = await h.sessions.list(await h.engine.authenticate(fresh.token, ctx(2)));
    assert.deepEqual(
      list.sessions.map((s) => s.id),
      [fresh.principal.session.id]
    );
    assert.ok(
      h.store.sessions.get(old.principal.session.id)!.revokedAt === null,
      'still unrevoked in storage'
    );
  });

  test('missing device metadata is reported as null, never guessed', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const s = await alice.signIn(1);
    h.store.sessions.get(s.principal.session.id)!.userAgent = null;
    h.store.sessions.get(s.principal.session.id)!.ipAddress = null;
    const [view] = (await h.sessions.list(s.principal)).sessions;
    assert.equal(view.device, null);
    assert.equal(view.browser, null);
    assert.equal(view.operatingSystem, null);
    assert.equal(view.ipAddress, null);
  });
});

describe('individual revocation', () => {
  test('revoking another of my sessions cuts it off immediately and records why', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const laptop = await alice.signIn(1);
    const phone = await alice.signIn(2);
    const result = await h.sessions.revoke(laptop.principal, phone.principal.session.id, ctx(1));
    assert.deepEqual(result, { revoked: true, currentSessionRevoked: false });
    await rejects(h.engine.authenticate(phone.token, ctx(2)), 'unauthenticated');
    const row = h.store.sessions.get(phone.principal.session.id)!;
    assert.ok(row.revokedAt);
    assert.equal(row.revokedReason, 'revoked_by_admin');
    assert.ok(
      h.store.auditLog.some(
        (e) => e.event === 'session_revoked' && e.sessionId === phone.principal.session.id
      )
    );
    assert.ok(await h.engine.authenticate(laptop.token, ctx(1)), 'my session is unaffected');
  });

  test('repeating a revocation is a safe no-op', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const a = await alice.signIn(1);
    const b = await alice.signIn(2);
    await h.sessions.revoke(a.principal, b.principal.session.id, ctx());
    assert.deepEqual(await h.sessions.revoke(a.principal, b.principal.session.id, ctx()), {
      revoked: false,
      currentSessionRevoked: false
    });
  });

  test("another admin's session and unknown ids get the same 404, and nothing changes", async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const bob = await h.admin('bob@nabdew.com');
    const a = await alice.signIn(1);
    const b = await bob.signIn(2);
    const foreign = await h.sessions
      .revoke(a.principal, b.principal.session.id, ctx())
      .catch((e) => e);
    const unknown = await h.sessions.revoke(a.principal, randomUUID(), ctx()).catch((e) => e);
    assert.equal(foreign.code, 'session_not_found');
    assert.deepEqual([foreign.status, foreign.message], [unknown.status, unknown.message]);
    await rejects(h.sessions.revoke(a.principal, randomUUID(), ctx()), 'session_not_found');
    await rejects(h.sessions.revoke(a.principal, 'not-a-uuid', ctx()), 'session_not_found');
    assert.ok(await h.engine.authenticate(b.token, ctx(2)), "bob's session untouched");
    assert.ok(h.store.auditLog.some((e) => e.event === 'session_revoke_denied'));
    assert.ok(h.store.auditLog.some((e) => e.reason === 'foreign_session_revoke_attempt'));
  });

  test('revoking my current session logs me out', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const a = await alice.signIn(1);
    const result = await h.sessions.revoke(a.principal, a.principal.session.id, ctx());
    assert.deepEqual(result, { revoked: true, currentSessionRevoked: true });
    await rejects(h.engine.authenticate(a.token, ctx()), 'unauthenticated');
  });
});

describe('bulk revocation', () => {
  test('revokes all my other sessions, keeps mine, leaves other admins alone', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const bob = await h.admin('bob@nabdew.com');
    const keep = await alice.signIn(1);
    const others = [await alice.signIn(2), await alice.signIn(3), await alice.signIn(4)];
    const bobs = await bob.signIn(5);

    assert.deepEqual(await h.sessions.revokeOthers(keep.principal, ctx()), { revokedCount: 3 });
    for (const other of others)
      await rejects(h.engine.authenticate(other.token, ctx()), 'unauthenticated');
    assert.ok(await h.engine.authenticate(keep.token, ctx()));
    assert.ok(await h.engine.authenticate(bobs.token, ctx(5)));
    assert.deepEqual(
      await h.sessions.revokeOthers(keep.principal, ctx()),
      { revokedCount: 0 },
      'repeat is safe'
    );
    assert.ok(
      h.store.auditLog.some((e) => e.event === 'sessions_revoked_bulk' && e.reason === 'revoked:3')
    );
  });

  test('if my own session was revoked concurrently, nothing else is revoked', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const a = await alice.signIn(1);
    const b = await alice.signIn(2);
    // B revokes A while A's "revoke others" request is in flight with a stale principal.
    await h.sessions.revoke(b.principal, a.principal.session.id, ctx());
    await rejects(h.sessions.revokeOthers(a.principal, ctx()), 'unauthenticated');
    assert.ok(
      await h.engine.authenticate(b.token, ctx(2)),
      'B survives: A could not act after losing its session'
    );
  });

  test('concurrent bulk revocations from two sessions leave exactly one survivor at most', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const a = await alice.signIn(1);
    const b = await alice.signIn(2);
    const results = await Promise.allSettled([
      h.sessions.revokeOthers(a.principal, ctx()),
      h.sessions.revokeOthers(b.principal, ctx())
    ]);
    const alive = [a, b].filter((s) => !h.store.sessions.get(s.principal.session.id)!.revokedAt);
    assert.equal(alive.length, 1);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  });
});

describe('expiration and account status', () => {
  test('absolute expiry wins over activity; idle expiry applies without activity', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const s = await alice.signIn();
    for (let i = 0; i < 16; i += 1) {
      h.clock.now += 29 * MIN;
      await h.engine.authenticate(s.token, ctx());
    }
    h.clock.now += 29 * MIN;
    await rejects(h.engine.authenticate(s.token, ctx()), 'session_expired');
    await rejects(h.engine.authenticate(s.token, ctx()), 'unauthenticated');
  });

  test('passive (polling) requests do not extend the idle timeout', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const s = await alice.signIn();
    for (let i = 0; i < 5; i += 1) {
      h.clock.now += 5 * MIN;
      await h.engine.authenticate(s.token, ctx(), { touch: false });
    }
    h.clock.now += 6 * MIN; // 31 minutes since the last real activity
    await rejects(h.engine.authenticate(s.token, ctx(), { touch: false }), 'session_expired');
  });

  test('sessionStatus derives ACTIVE / EXPIRED / REVOKED', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const s = await alice.signIn();
    const row = h.store.sessions.get(s.principal.session.id)!;
    assert.equal(sessionStatus(row, new Date(h.clock.now), 30 * MIN), 'ACTIVE');
    assert.equal(sessionStatus(row, new Date(h.clock.now + 31 * MIN), 30 * MIN), 'EXPIRED');
    await h.engine.logout(s.token, ctx());
    assert.equal(
      sessionStatus(h.store.sessions.get(row.id)!, new Date(h.clock.now), 30 * MIN),
      'REVOKED'
    );
  });

  for (const status of ['suspended', 'disabled'] as const) {
    test(`${status} admins lose access on their next request`, async () => {
      const h = await harness();
      const alice = await h.admin('alice@nabdew.com');
      const s = await alice.signIn();
      h.store.admins.get(alice.record.id)!.status = status;
      await rejects(h.engine.authenticate(s.token, ctx()), 'unauthenticated');
      h.store.admins.get(alice.record.id)!.status = 'active';
      await rejects(h.engine.authenticate(s.token, ctx()), 'unauthenticated'); // stays revoked
    });
  }

  test('role changes apply on the next request (permissions are read fresh)', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const s = await alice.signIn();
    h.store.admins.get(alice.record.id)!.role = 'support';
    assert.deepEqual((await h.engine.authenticate(s.token, ctx())).permissions, ['users:read']);
  });
});

describe('distributed validity and failure handling', () => {
  test('a revocation through one instance is enforced by another immediately', async () => {
    const h = await harness();
    const instanceA = h.makeEngine();
    const instanceB = h.makeEngine();
    const alice = await h.admin('alice@nabdew.com');
    const keep = await alice.signIn(1);
    const victim = await alice.signIn(2);
    assert.ok(await instanceB.authenticate(victim.token, ctx(2)));
    await h.sessions.revoke(
      await instanceA.authenticate(keep.token, ctx(1)),
      victim.principal.session.id,
      ctx(1)
    );
    await rejects(instanceB.authenticate(victim.token, ctx(2)), 'unauthenticated');
  });

  test('if the session store is unreachable, requests fail closed with 503', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const s = await alice.signIn();
    let reported: unknown;
    const broken = new AdminAuthEngine({
      store: Object.assign(Object.create(h.store), {
        findSessionByTokenHash: async () => {
          throw new Error('connection refused');
        }
      }),
      audit: h.store,
      throttle: new Throttle(h.store, () => new Date(h.clock.now)),
      hasher,
      secretBox: new SecretBox(randomBytes(32)),
      config: defaultAdminAuthConfig({ fingerprintSecret: randomBytes(32).toString('hex') }),
      now: () => new Date(h.clock.now),
      onInfrastructureError: (error) => (reported = error)
    });
    const error = await broken.authenticate(s.token, ctx()).catch((e) => e);
    assert.ok(error instanceof AdminAuthError);
    assert.equal(error.code, 'auth_unavailable');
    assert.equal(error.status, 503);
    assert.ok(reported instanceof Error);
  });

  test('probing with stale or guessed cookies is audited and flagged', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const s = await alice.signIn();
    await h.engine.logout(s.token, ctx());
    await rejects(h.engine.authenticate(s.token, ctx(7)), 'unauthenticated');
    assert.ok(
      h.store.auditLog.some(
        (e) => e.event === 'invalid_session_access' && e.sessionId === s.principal.session.id
      )
    );
    for (let i = 0; i < 20; i += 1) {
      await rejects(
        h.engine.authenticate(randomBytes(32).toString('base64url'), ctx(7)),
        'unauthenticated'
      );
    }
    assert.ok(h.store.auditLog.some((e) => e.reason === 'invalid_session_threshold'));
  });

  test('session creation is audited with MFA context', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const s = await alice.signIn();
    const created = h.store.auditLog.find((e) => e.event === 'session_created');
    assert.equal(created?.sessionId, s.principal.session.id);
    assert.equal(created?.reason, 'password+totp');
  });
});

describe('reauthentication', () => {
  test('without a grant the action is refused with reauth_required and its scope', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const s = await alice.signIn();
    const error = await h.reauth
      .authorize(s.principal, 'sessions.revoke_others', null, ctx())
      .catch((e) => e);
    assert.ok(error instanceof AdminAuthError);
    assert.equal(error.code, 'reauth_required');
    assert.equal(error.status, 403);
    assert.deepEqual(error.details, { action: 'sessions.revoke_others', resourceId: null });
    assert.ok(h.store.auditLog.some((e) => e.event === 'reauth_required'));
  });

  test('a verified grant authorizes exactly one execution of that action', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const s = await alice.signIn();
    const grant = await stepUp(h, s.principal, alice.code, 'sessions.revoke_others');
    assert.equal(grant.action, 'sessions.revoke_others');
    await h.reauth.authorize(s.principal, 'sessions.revoke_others', null, ctx());
    await rejects(
      h.reauth.authorize(s.principal, 'sessions.revoke_others', null, ctx()),
      'reauth_required'
    );
    assert.ok(h.store.auditLog.some((e) => e.event === 'reauth_succeeded'));
    assert.ok(h.store.auditLog.some((e) => e.event === 'sensitive_action_authorized'));
  });

  test('a grant does not authorize another action or another resource', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const s = await alice.signIn();
    const target = randomUUID();
    await stepUp(h, s.principal, alice.code, 'users.set_status', target);
    await rejects(
      h.reauth.authorize(s.principal, 'sessions.revoke_others', null, ctx()),
      'reauth_required'
    );
    await rejects(
      h.reauth.authorize(s.principal, 'users.set_status', randomUUID(), ctx()),
      'reauth_required'
    );
    await h.reauth.authorize(s.principal, 'users.set_status', target.toUpperCase(), ctx());
  });

  test('grants expire', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const s = await alice.signIn();
    await stepUp(h, s.principal, alice.code, 'sessions.revoke_others');
    h.clock.now += 5 * MIN;
    await rejects(
      h.reauth.authorize(s.principal, 'sessions.revoke_others', null, ctx()),
      'reauth_required'
    );
  });

  test('wrong password or wrong code is rejected and grants nothing', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const s = await alice.signIn();
    const started = await h.reauth.start(s.principal, { action: 'sessions.revoke_others' }, ctx());
    const wrongCode = alice.code() === '000000' ? '111111' : '000000';
    await rejects(
      h.reauth.verify(
        s.principal,
        { challengeToken: started.challengeToken, password: 'nope', code: alice.code() },
        ctx()
      ),
      'reauth_failed'
    );
    await rejects(
      h.reauth.verify(
        s.principal,
        { challengeToken: started.challengeToken, password: PASSWORD, code: wrongCode },
        ctx()
      ),
      'reauth_failed'
    );
    await rejects(
      h.reauth.verify(
        s.principal,
        { challengeToken: started.challengeToken, code: alice.code() },
        ctx()
      ),
      'reauth_failed'
    );
    await rejects(
      h.reauth.authorize(s.principal, 'sessions.revoke_others', null, ctx()),
      'reauth_required'
    );
    const serialized = JSON.stringify(h.store.auditLog);
    assert.equal(serialized.includes(PASSWORD), false);
    assert.equal(serialized.includes('"nope"'), false);
  });

  test('expired, reused and exhausted challenges are rejected', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const s = await alice.signIn();

    const expired = await h.reauth.start(s.principal, { action: 'sessions.revoke_others' }, ctx());
    h.clock.now += 5 * MIN + 1;
    await rejects(
      h.reauth.verify(
        s.principal,
        { challengeToken: expired.challengeToken, password: PASSWORD, code: alice.code() },
        ctx()
      ),
      'reauth_challenge_expired'
    );

    const used = await h.reauth.start(s.principal, { action: 'sessions.revoke_others' }, ctx());
    await h.reauth.verify(
      s.principal,
      { challengeToken: used.challengeToken, password: PASSWORD, code: alice.code() },
      ctx()
    );
    h.clock.now += 30_000;
    await rejects(
      h.reauth.verify(
        s.principal,
        { challengeToken: used.challengeToken, password: PASSWORD, code: alice.code() },
        ctx()
      ),
      'invalid_reauth_challenge'
    );

    const brute = await h.reauth.start(s.principal, { action: 'admin.mfa.change' }, ctx());
    for (let i = 0; i < 4; i += 1) {
      await rejects(
        h.reauth.verify(
          s.principal,
          { challengeToken: brute.challengeToken, password: 'x', code: '000000' },
          ctx()
        ),
        'reauth_failed'
      );
    }
    await rejects(
      h.reauth.verify(
        s.principal,
        { challengeToken: brute.challengeToken, password: 'x', code: '000000' },
        ctx()
      ),
      'invalid_reauth_challenge'
    );
    // The admin is now temporarily blocked from further attempts.
    const next = await h.reauth.start(s.principal, { action: 'admin.mfa.change' }, ctx());
    await rejects(
      h.reauth.verify(
        s.principal,
        { challengeToken: next.challengeToken, password: PASSWORD, code: alice.code() },
        ctx()
      ),
      'rate_limited'
    );
  });

  test('a challenge cannot be used from another session of the same admin', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const a = await alice.signIn(1);
    const b = await alice.signIn(2);
    const started = await h.reauth.start(a.principal, { action: 'sessions.revoke_others' }, ctx());
    await rejects(
      h.reauth.verify(
        b.principal,
        { challengeToken: started.challengeToken, password: PASSWORD, code: alice.code() },
        ctx()
      ),
      'invalid_reauth_challenge'
    );
    assert.ok(h.store.auditLog.some((e) => e.reason === 'reauth_challenge_transfer_attempt'));
  });

  test('a challenge cannot be used by another administrator', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const bob = await h.admin('bob@nabdew.com');
    const a = await alice.signIn(1);
    const b = await bob.signIn(2);
    const started = await h.reauth.start(a.principal, { action: 'sessions.revoke_others' }, ctx());
    await rejects(
      h.reauth.verify(
        b.principal,
        { challengeToken: started.challengeToken, password: PASSWORD, code: bob.code() },
        ctx()
      ),
      'invalid_reauth_challenge'
    );
  });

  test('a grant dies with its session', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const a = await alice.signIn(1);
    const b = await alice.signIn(2);
    await stepUp(h, a.principal, alice.code, 'sessions.revoke_others');
    await rejects(
      h.reauth.authorize(b.principal, 'sessions.revoke_others', null, ctx()),
      'reauth_required'
    );
  });

  test('a TOTP code used for reauthentication cannot be replayed', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const s = await alice.signIn();
    const code = alice.code();
    const first = await h.reauth.start(s.principal, { action: 'sessions.revoke_others' }, ctx());
    await h.reauth.verify(
      s.principal,
      { challengeToken: first.challengeToken, password: PASSWORD, code },
      ctx()
    );
    const second = await h.reauth.start(s.principal, { action: 'admin.mfa.change' }, ctx());
    await rejects(
      h.reauth.verify(
        s.principal,
        { challengeToken: second.challengeToken, password: PASSWORD, code },
        ctx()
      ),
      'reauth_failed'
    );
  });

  test('starting a new challenge supersedes the pending one for the same scope', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const s = await alice.signIn();
    const first = await h.reauth.start(s.principal, { action: 'sessions.revoke_others' }, ctx());
    await h.reauth.start(s.principal, { action: 'sessions.revoke_others' }, ctx());
    await rejects(
      h.reauth.verify(
        s.principal,
        { challengeToken: first.challengeToken, password: PASSWORD, code: alice.code() },
        ctx()
      ),
      'invalid_reauth_challenge'
    );
  });

  test('scope rules: resource-bound actions need an id, others refuse one, unknown actions fail', async () => {
    const h = await harness();
    const alice = await h.admin('alice@nabdew.com');
    const s = await alice.signIn();
    await rejects(
      h.reauth.start(s.principal, { action: 'users.set_status' }, ctx()),
      'invalid_reauth_challenge'
    );
    await rejects(
      h.reauth.start(s.principal, { action: 'sessions.revoke_others', resourceId: 'x' }, ctx()),
      'invalid_reauth_challenge'
    );
    await rejects(
      h.reauth.start(s.principal, { action: 'everything' }, ctx()),
      'invalid_reauth_challenge'
    );
  });

  test('factor policy always keeps TOTP', () => {
    assert.deepEqual(parseReauthFactors('password'), ['password', 'totp']);
    assert.deepEqual(parseReauthFactors('totp'), ['totp']);
    assert.deepEqual(parseReauthFactors(undefined), ['password', 'totp']);
    assert.throws(() => parseReauthFactors('sms'));
  });
});
