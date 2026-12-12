import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test, { describe } from 'node:test';
import { AdminAuthEngine, defaultAdminAuthConfig, mfaSecretAad } from './engine';
import { AdminAuthError } from './errors';
import { MemoryAdminAuthStore } from './memory-store';
import { PasswordHasher } from './password-hasher';
import { SecretBox } from './secret-box';
import { Throttle } from './throttle';
import { hashToken } from './tokens';
import { base32Decode, hotp, timeStep } from './totp';
import type { AdminRecord, RequestContext } from './types';

const PASSWORD = 'Ops-Admin-Passphrase-42!';
const ctx: RequestContext = { ip: '203.0.113.7', userAgent: 'node-test' };
const hasher = new PasswordHasher({ memoryKiB: 8192, passes: 1, parallelism: 1 });
const passwordHash = hasher.hash(PASSWORD);

async function harness(now = Date.UTC(2026, 11, 12, 9, 0, 5)) {
  const clock = { now };
  const store = new MemoryAdminAuthStore();
  const box = new SecretBox(randomBytes(32));
  const engine = new AdminAuthEngine({
    store,
    audit: store,
    throttle: new Throttle(store, () => new Date(clock.now)),
    hasher,
    secretBox: box,
    config: defaultAdminAuthConfig({ fingerprintSecret: randomBytes(32).toString('hex') }),
    now: () => new Date(clock.now)
  });
  const hash = await passwordHash;

  const addActive = (overrides: Partial<AdminRecord> = {}) => {
    const secret = randomBytes(20);
    const admin = store.addAdmin({
      email: 'ops@nabdew.com',
      passwordHash: hash,
      status: 'active',
      mfaEnabled: true,
      ...overrides
    });
    admin.mfaSecretEnc = box.seal(secret, mfaSecretAad(admin.id));
    return { admin, code: (offset = 0) => hotp(secret, timeStep(clock.now) + offset) };
  };
  const addPending = (overrides: Partial<AdminRecord> = {}) =>
    store.addAdmin({
      email: 'new@nabdew.com',
      passwordHash: hash,
      status: 'pending_mfa',
      mfaEnrollmentExpiresAt: new Date(clock.now + 72 * 3600_000),
      ...overrides
    });

  return { clock, store, box, engine, addActive, addPending };
}

async function rejects(promise: Promise<unknown>, code: AdminAuthError['code']) {
  await assert.rejects(promise, (error: unknown) => {
    assert.ok(error instanceof AdminAuthError, `expected AdminAuthError, got ${String(error)}`);
    assert.equal(error.code, code);
    return true;
  });
}

describe('admin login (primary factor)', () => {
  test('valid credentials return an MFA challenge and create no session', async () => {
    const { engine, store, addActive } = await harness();
    addActive();
    const result = await engine.login({ email: ' OPS@nabdew.com ', password: PASSWORD }, ctx);
    assert.equal(result.mfaRequired, true);
    assert.equal(result.step, 'verify');
    assert.match(result.challengeToken, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(store.sessions.size, 0, 'no session before MFA');
    const stored = [...store.challenges.values()][0];
    assert.notEqual(stored.tokenHash, result.challengeToken, 'challenge stored hashed');
  });

  test('a challenge token is not a session token', async () => {
    const { engine, addActive } = await harness();
    addActive();
    const { challengeToken } = await engine.login(
      { email: 'ops@nabdew.com', password: PASSWORD },
      ctx
    );
    await rejects(engine.authenticate(challengeToken, ctx), 'unauthenticated');
  });

  test('wrong password and unknown email fail identically', async () => {
    const { engine, store, addActive } = await harness();
    addActive();
    const wrong = await engine
      .login({ email: 'ops@nabdew.com', password: 'nope' }, ctx)
      .catch((e) => e);
    const unknown = await engine
      .login({ email: 'ghost@nabdew.com', password: PASSWORD }, ctx)
      .catch((e) => e);
    for (const error of [wrong, unknown]) {
      assert.ok(error instanceof AdminAuthError);
      assert.equal(error.code, 'invalid_credentials');
      assert.equal(error.status, 401);
    }
    assert.equal(wrong.message, unknown.message);
    const unknownAudit = store.auditLog.find((e) => e.reason === 'unknown_account')!;
    assert.ok(
      unknownAudit.subjectFingerprint && !unknownAudit.subjectFingerprint.includes('ghost')
    );
  });

  for (const status of ['suspended', 'disabled'] as const) {
    test(`${status} administrators cannot authenticate, even with the right password`, async () => {
      const { engine, store, addActive } = await harness();
      addActive({ status });
      await rejects(
        engine.login({ email: 'ops@nabdew.com', password: PASSWORD }, ctx),
        'invalid_credentials'
      );
      assert.equal(store.challenges.size, 0);
      assert.equal(store.auditLog.at(-1)?.reason, status);
    });
  }

  test('an "active" admin without MFA configured is refused', async () => {
    const { engine, store } = await harness();
    store.addAdmin({ email: 'ops@nabdew.com', passwordHash: await passwordHash, status: 'active' });
    await rejects(
      engine.login({ email: 'ops@nabdew.com', password: PASSWORD }, ctx),
      'invalid_credentials'
    );
  });

  test('a merchant identity does not exist in the admin store, so it cannot log in here', async () => {
    const { engine } = await harness();
    await rejects(
      engine.login({ email: 'demo@nabdew.local', password: 'NabdewDemo!2026' }, ctx),
      'invalid_credentials'
    );
  });

  test('repeated failures on one account are temporarily blocked, then recover', async () => {
    const { engine, clock, addActive } = await harness();
    addActive();
    for (let i = 0; i < 5; i += 1) {
      await rejects(
        engine.login({ email: 'ops@nabdew.com', password: 'bad' }, ctx),
        'invalid_credentials'
      );
    }
    const blocked = await engine
      .login({ email: 'ops@nabdew.com', password: PASSWORD }, ctx)
      .catch((e) => e);
    assert.equal(blocked.code, 'rate_limited');
    assert.ok(blocked.retryAfterSeconds > 0);

    clock.now += 15 * 60_000 + 1000;
    const result = await engine.login({ email: 'ops@nabdew.com', password: PASSWORD }, ctx);
    assert.equal(result.mfaRequired, true, 'block is temporary, not a permanent lockout');
  });

  test('unknown emails are throttled exactly like real ones', async () => {
    const { engine } = await harness();
    for (let i = 0; i < 5; i += 1) {
      await rejects(
        engine.login({ email: 'ghost@nabdew.com', password: 'bad' }, ctx),
        'invalid_credentials'
      );
    }
    await rejects(
      engine.login({ email: 'ghost@nabdew.com', password: 'bad' }, ctx),
      'rate_limited'
    );
  });

  test('one IP is limited across many accounts', async () => {
    const { engine } = await harness();
    for (let i = 0; i < 20; i += 1) {
      await rejects(
        engine.login({ email: `user${i}@x.io`, password: 'bad' }, ctx),
        'invalid_credentials'
      );
    }
    await rejects(engine.login({ email: 'other@x.io', password: 'bad' }, ctx), 'rate_limited');
    await rejects(
      engine.login({ email: 'other@x.io', password: 'bad' }, { ...ctx, ip: '198.51.100.1' }),
      'invalid_credentials'
    );
  });
});

describe('MFA verification', () => {
  test('full flow: password → TOTP → session → me → logout', async () => {
    const { engine, store, addActive } = await harness();
    const { admin, code } = addActive();
    const login = await engine.login({ email: 'ops@nabdew.com', password: PASSWORD }, ctx);
    const issued = await engine.verifyMfa(
      { challengeToken: login.challengeToken, code: code() },
      ctx
    );

    assert.equal(store.sessions.size, 1);
    const session = [...store.sessions.values()][0];
    assert.equal(session.tokenHash, hashToken(issued.sessionToken), 'only the hash is stored');
    assert.equal(issued.principal.adminId, admin.id);
    assert.equal(JSON.stringify(issued.principal).includes('mfaSecret'), false);

    const me = await engine.authenticate(issued.sessionToken, ctx);
    assert.equal(me.email, 'ops@nabdew.com');
    assert.deepEqual(me.permissions, ['users:read', 'users:write', 'admins:read']);

    await engine.logout(issued.sessionToken, ctx);
    await rejects(engine.authenticate(issued.sessionToken, ctx), 'unauthenticated');
    const events = store.auditLog.map((e) => e.event);
    for (const event of ['login_password_verified', 'mfa_verified', 'login_succeeded', 'logout']) {
      assert.ok(events.includes(event as never), `audited ${event}`);
    }
  });

  test('an invalid code is rejected and no session is created', async () => {
    const { engine, store, addActive } = await harness();
    const { code } = addActive();
    const login = await engine.login({ email: 'ops@nabdew.com', password: PASSWORD }, ctx);
    const wrong = code() === '000000' ? '111111' : '000000';
    await rejects(
      engine.verifyMfa({ challengeToken: login.challengeToken, code: wrong }, ctx),
      'invalid_mfa_code'
    );
    assert.equal(store.sessions.size, 0);
  });

  test('a challenge is single-use', async () => {
    const { engine, clock, addActive } = await harness();
    const { code } = addActive();
    const login = await engine.login({ email: 'ops@nabdew.com', password: PASSWORD }, ctx);
    await engine.verifyMfa({ challengeToken: login.challengeToken, code: code() }, ctx);
    clock.now += 30_000;
    await rejects(
      engine.verifyMfa({ challengeToken: login.challengeToken, code: code() }, ctx),
      'invalid_challenge'
    );
  });

  test('an expired challenge is rejected and burned', async () => {
    const { engine, clock, store, addActive } = await harness();
    const { code } = addActive();
    const login = await engine.login({ email: 'ops@nabdew.com', password: PASSWORD }, ctx);
    clock.now += 5 * 60_000 + 1;
    await rejects(
      engine.verifyMfa({ challengeToken: login.challengeToken, code: code() }, ctx),
      'invalid_challenge'
    );
    assert.ok(store.auditLog.some((e) => e.event === 'mfa_challenge_expired'));
    assert.equal(store.sessions.size, 0);
  });

  test('a TOTP code that already signed in cannot be replayed on a new challenge', async () => {
    const { engine, addActive } = await harness();
    const { code } = addActive();
    const first = await engine.login({ email: 'ops@nabdew.com', password: PASSWORD }, ctx);
    const used = code();
    await engine.verifyMfa({ challengeToken: first.challengeToken, code: used }, ctx);
    const second = await engine.login({ email: 'ops@nabdew.com', password: PASSWORD }, ctx);
    await rejects(
      engine.verifyMfa({ challengeToken: second.challengeToken, code: used }, ctx),
      'invalid_mfa_code'
    );
  });

  test('five wrong codes burn the challenge and block further MFA attempts temporarily', async () => {
    const { engine, clock, addActive } = await harness();
    const { code } = addActive();
    const login = await engine.login({ email: 'ops@nabdew.com', password: PASSWORD }, ctx);
    const wrong = code() === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i += 1) {
      await rejects(
        engine.verifyMfa({ challengeToken: login.challengeToken, code: wrong }, ctx),
        'invalid_mfa_code'
      );
    }
    await rejects(
      engine.verifyMfa({ challengeToken: login.challengeToken, code: wrong }, ctx),
      'invalid_challenge'
    );
    await rejects(
      engine.verifyMfa({ challengeToken: login.challengeToken, code: code() }, ctx),
      'invalid_challenge'
    );

    const again = await engine.login({ email: 'ops@nabdew.com', password: PASSWORD }, ctx);
    await rejects(
      engine.verifyMfa({ challengeToken: again.challengeToken, code: code() }, ctx),
      'rate_limited'
    );

    clock.now += 15 * 60_000 + 1000;
    const later = await engine.login({ email: 'ops@nabdew.com', password: PASSWORD }, ctx);
    const issued = await engine.verifyMfa(
      { challengeToken: later.challengeToken, code: code() },
      ctx
    );
    assert.ok(issued.sessionToken);
  });

  test('an enrollment challenge cannot be used on the verify endpoint and vice versa', async () => {
    const { engine, addActive, addPending } = await harness();
    const { code } = addActive();
    addPending();
    const verify = await engine.login({ email: 'ops@nabdew.com', password: PASSWORD }, ctx);
    const enroll = await engine.login({ email: 'new@nabdew.com', password: PASSWORD }, ctx);
    await rejects(
      engine.beginEnrollment({ challengeToken: verify.challengeToken }, ctx),
      'invalid_challenge'
    );
    await rejects(
      engine.verifyMfa({ challengeToken: enroll.challengeToken, code: code() }, ctx),
      'invalid_challenge'
    );
  });

  test('suspending an admin mid-flow invalidates the challenge', async () => {
    const { engine, store, addActive } = await harness();
    const { admin, code } = addActive();
    const login = await engine.login({ email: 'ops@nabdew.com', password: PASSWORD }, ctx);
    store.admins.get(admin.id)!.status = 'suspended';
    await rejects(
      engine.verifyMfa({ challengeToken: login.challengeToken, code: code() }, ctx),
      'invalid_challenge'
    );
    assert.equal(store.sessions.size, 0);
  });

  test('malformed and forged challenge tokens are rejected', async () => {
    const { engine } = await harness();
    for (const token of ['', 'x', 'A'.repeat(43), '../../etc/passwd']) {
      await rejects(
        engine.verifyMfa({ challengeToken: token, code: '123456' }, ctx),
        'invalid_challenge'
      );
    }
  });
});

describe('mandatory MFA enrollment', () => {
  test('starting enrollment returns authenticator details, stores the secret encrypted, grants nothing', async () => {
    const { engine, store, box, addPending } = await harness();
    const admin = addPending();
    const login = await engine.login({ email: 'new@nabdew.com', password: PASSWORD }, ctx);
    assert.equal(login.step, 'enroll');
    assert.equal(store.sessions.size, 0);

    const details = await engine.beginEnrollment({ challengeToken: login.challengeToken }, ctx);
    assert.match(details.otpauthUri, /^otpauth:\/\/totp\//);
    const secret = base32Decode(details.secret);
    const stored = [...store.challenges.values()][0].pendingSecretEnc!;
    assert.ok(!stored.includes(details.secret), 'pending secret encrypted at rest');
    assert.deepEqual(box.open(stored, mfaSecretAad(admin.id)), secret);
    assert.equal(store.sessions.size, 0, 'starting enrollment grants nothing');
  });

  test('enrollment completes with a code from the issued secret', async () => {
    const { engine, store, clock, addPending } = await harness();
    const admin = addPending();
    const login = await engine.login({ email: 'new@nabdew.com', password: PASSWORD }, ctx);
    const details = await engine.beginEnrollment({ challengeToken: login.challengeToken }, ctx);
    const secret = base32Decode(details.secret);

    await rejects(
      engine.completeEnrollment(
        {
          challengeToken: login.challengeToken,
          code: hotp(secret, timeStep(clock.now)) === '000000' ? '111111' : '000000'
        },
        ctx
      ),
      'invalid_mfa_code'
    );
    assert.equal(store.admins.get(admin.id)!.mfaEnabled, false, 'not activated by a wrong code');

    const issued = await engine.completeEnrollment(
      { challengeToken: login.challengeToken, code: hotp(secret, timeStep(clock.now)) },
      ctx
    );
    const updated = store.admins.get(admin.id)!;
    assert.equal(updated.status, 'active');
    assert.equal(updated.mfaEnabled, true);
    assert.ok(updated.mfaSecretEnc && !updated.mfaSecretEnc.includes(details.secret));
    assert.ok((await engine.authenticate(issued.sessionToken, ctx)).mfaEnabled);
    assert.ok(store.auditLog.some((e) => e.event === 'mfa_enrolled'));

    // The enrollment secret is issued once; the challenge cannot restart enrollment.
    await rejects(
      engine.beginEnrollment({ challengeToken: login.challengeToken }, ctx),
      'invalid_challenge'
    );
    // The next login goes through normal verification, not enrollment.
    clock.now += 30_000;
    const next = await engine.login({ email: 'new@nabdew.com', password: PASSWORD }, ctx);
    assert.equal(next.step, 'verify');
  });

  test('requesting the secret twice on one challenge kills the attempt', async () => {
    const { engine, addPending } = await harness();
    addPending();
    const login = await engine.login({ email: 'new@nabdew.com', password: PASSWORD }, ctx);
    await engine.beginEnrollment({ challengeToken: login.challengeToken }, ctx);
    await rejects(
      engine.beginEnrollment({ challengeToken: login.challengeToken }, ctx),
      'invalid_challenge'
    );
  });

  test('completing enrollment without starting it is rejected', async () => {
    const { engine, store, addPending } = await harness();
    addPending();
    const login = await engine.login({ email: 'new@nabdew.com', password: PASSWORD }, ctx);
    await rejects(
      engine.completeEnrollment({ challengeToken: login.challengeToken, code: '123456' }, ctx),
      'invalid_challenge'
    );
    assert.equal(store.sessions.size, 0);
  });

  test('enrollment is refused once the provisioning window has passed', async () => {
    const { engine, store, clock, addPending } = await harness();
    addPending({ mfaEnrollmentExpiresAt: new Date(clock.now - 1) });
    await rejects(
      engine.login({ email: 'new@nabdew.com', password: PASSWORD }, ctx),
      'invalid_credentials'
    );
    assert.equal(store.auditLog.at(-1)?.reason, 'enrollment_window_expired');
  });

  test('a pending admin cannot reach the verify step or any session without enrolling', async () => {
    const { engine, store, addPending } = await harness();
    addPending();
    const login = await engine.login({ email: 'new@nabdew.com', password: PASSWORD }, ctx);
    await rejects(
      engine.verifyMfa({ challengeToken: login.challengeToken, code: '123456' }, ctx),
      'invalid_challenge'
    );
    await rejects(engine.authenticate(login.challengeToken, ctx), 'unauthenticated');
    assert.equal(store.sessions.size, 0);
  });
});

describe('admin sessions', () => {
  async function signedIn() {
    const h = await harness();
    const { code } = h.addActive();
    const login = await h.engine.login({ email: 'ops@nabdew.com', password: PASSWORD }, ctx);
    const issued = await h.engine.verifyMfa(
      { challengeToken: login.challengeToken, code: code() },
      ctx
    );
    return { ...h, issued, code };
  }

  test('sessions expire after the idle timeout', async () => {
    const { engine, clock, issued, store } = await signedIn();
    clock.now += 31 * 60_000;
    await rejects(engine.authenticate(issued.sessionToken, ctx), 'session_expired');
    await rejects(engine.authenticate(issued.sessionToken, ctx), 'unauthenticated');
    assert.equal([...store.sessions.values()][0].revokedReason, 'idle_timeout');
  });

  test('activity extends the idle window but never the absolute lifetime', async () => {
    const { engine, clock, issued } = await signedIn();
    for (let i = 0; i < 16; i += 1) {
      clock.now += 29 * 60_000;
      await engine.authenticate(issued.sessionToken, ctx);
    }
    clock.now += 29 * 60_000;
    await rejects(engine.authenticate(issued.sessionToken, ctx), 'session_expired');
  });

  test('suspending an admin ends their live sessions', async () => {
    const { engine, store, issued } = await signedIn();
    const adminId = [...store.admins.keys()][0];
    store.admins.get(adminId)!.status = 'suspended';
    await rejects(engine.authenticate(issued.sessionToken, ctx), 'unauthenticated');
  });

  test('invalid or forged session identifiers are rejected', async () => {
    const { engine } = await signedIn();
    for (const token of [undefined, null, '', 'abc', 'A'.repeat(43)]) {
      await rejects(engine.authenticate(token, ctx), 'unauthenticated');
    }
  });

  test('re-authenticating rotates: the previous session identifier is revoked', async () => {
    const { engine, clock, issued, code } = await signedIn();
    clock.now += 60_000;
    const login = await engine.login({ email: 'ops@nabdew.com', password: PASSWORD }, ctx);
    const next = await engine.verifyMfa(
      { challengeToken: login.challengeToken, code: code() },
      ctx,
      issued.sessionToken
    );
    assert.notEqual(next.sessionToken, issued.sessionToken);
    await rejects(engine.authenticate(issued.sessionToken, ctx), 'unauthenticated');
    assert.ok(await engine.authenticate(next.sessionToken, ctx));
  });

  test('logout is idempotent and tolerates garbage', async () => {
    const { engine, issued } = await signedIn();
    await engine.logout(issued.sessionToken, ctx);
    await engine.logout(issued.sessionToken, ctx);
    await engine.logout('garbage', ctx);
    await engine.logout(undefined, ctx);
  });

  test('audit entries never contain passwords, codes or tokens', async () => {
    const { engine, store, issued, code } = await signedIn();
    await engine
      .login({ email: 'ops@nabdew.com', password: 'wrong-Password-1' }, ctx)
      .catch(() => undefined);
    const serialized = JSON.stringify(store.auditLog);
    // TOTP codes are checked structurally: six digits can occur by chance inside hex ids.
    assert.ok(store.auditLog.every((entry) => !('code' in entry) && !('password' in entry)));
    void code;
    for (const secret of [
      PASSWORD,
      'wrong-Password-1',
      issued.sessionToken,
      hashToken(issued.sessionToken)
    ]) {
      assert.equal(serialized.includes(secret), false, `audit leaked ${secret.slice(0, 6)}…`);
    }
  });
});
