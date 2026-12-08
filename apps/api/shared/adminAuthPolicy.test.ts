import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ADMIN_AUTH_MESSAGES,
  ADMIN_HOME_PATH,
  ADMIN_REMEMBER_DEVICE_SUPPORTED,
  adminAuthHttpStatus,
  adminAuthOffersRegistration,
  adminCookieOptions,
  adminLoginNotice,
  adminSessionRedirect,
  adminTransportIsSecure,
  applyMfaPaste,
  authSubmitLabel,
  classifyAdminLogin,
  classifyAdminSession,
  classifyMfaAttempt,
  classifyMfaResend,
  clientIp,
  maskEmail,
  passwordFieldType,
  safeAdminPath,
  validateAdminCredentials,
  validateMfaCode
} from './adminAuthPolicy';

const admin = { role: 'admin' as const, isActive: true, isVerified: true };
const now = 1_700_000_000_000;

test('accepts a normal email and requires a password', () => {
  assert.equal(validateAdminCredentials({ email: 'admin@nabdew.local', password: 'secret' }), null);
  assert.equal(
    validateAdminCredentials({ email: '  Admin@Nabdew.local  ', password: 'secret' }),
    null
  );
});

test('rejects invalid email and empty password with field errors', () => {
  const errors = validateAdminCredentials({ email: 'not-an-email', password: '' });
  assert.equal(errors?.email, 'Enter a valid email address.');
  assert.equal(errors?.password, 'Enter your password.');
  assert.equal(validateAdminCredentials({ email: 'a@b.c', password: '' })?.password, 'Enter your password.');
});

test('password visibility and the submit label follow the pending flag', () => {
  assert.equal(passwordFieldType(false), 'password');
  assert.equal(passwordFieldType(true), 'text');
  assert.equal(authSubmitLabel(false, 'Sign in', 'Signing in…'), 'Sign in');
  assert.equal(authSubmitLabel(true, 'Sign in', 'Signing in…'), 'Signing in…');
});

test('unknown email and a wrong password are the same outcome', () => {
  const unknown = classifyAdminLogin({ passwordMatches: false, account: null });
  const wrong = classifyAdminLogin({ passwordMatches: false, account: admin });
  assert.deepEqual(unknown, { status: 'invalid_credentials' });
  assert.deepEqual(wrong, unknown);
  assert.doesNotMatch(ADMIN_AUTH_MESSAGES.invalid_credentials, /not found|does not exist|no account/i);
});

test('merchant, inactive, and unverified accounts are denied', () => {
  assert.equal(
    classifyAdminLogin({
      passwordMatches: true,
      account: { role: 'user', isActive: true, isVerified: true }
    }).status,
    'unauthorized'
  );
  assert.equal(
    classifyAdminLogin({
      passwordMatches: true,
      account: { role: 'admin', isActive: false, isVerified: true }
    }).status,
    'unauthorized'
  );
  assert.equal(
    classifyAdminLogin({
      passwordMatches: true,
      account: { role: 'admin', isActive: true, isVerified: false }
    }).status,
    'unauthorized'
  );
  assert.equal(ADMIN_AUTH_MESSAGES.unauthorized.includes('administration workspace'), true);
});

test('a valid admin password requires MFA and does not create a session by itself', () => {
  assert.deepEqual(classifyAdminLogin({ passwordMatches: true, account: admin }), {
    status: 'mfa_required'
  });
});

test('MFA paste keeps six digits and the code must be six digits', () => {
  assert.deepEqual(applyMfaPaste('12 34-56 extra'), ['1', '2', '3', '4', '5', '6']);
  assert.deepEqual(applyMfaPaste('123'), ['1', '2', '3', '', '', '']);
  assert.equal(validateMfaCode('123456'), null);
  assert.deepEqual(validateMfaCode(''), { code: 'Enter the 6-digit verification code.' });
  assert.ok(validateMfaCode('12345'));
  assert.ok(validateMfaCode('1234567'));
});

test('invalid, expired, and successful MFA decisions stay distinct', () => {
  const base = {
    found: true,
    consumed: false,
    expiresAt: now + 60_000,
    attempts: 0,
    maxAttempts: 5,
    now
  };
  assert.equal(classifyMfaAttempt({ ...base, codeMatches: false }), 'invalid');
  assert.equal(classifyMfaAttempt({ ...base, codeMatches: false, attempts: 4 }), 'locked');
  assert.equal(classifyMfaAttempt({ ...base, codeMatches: true, expiresAt: now - 1 }), 'expired');
  assert.equal(classifyMfaAttempt({ ...base, codeMatches: true }), 'ok');
  assert.equal(classifyMfaAttempt({ ...base, found: false, codeMatches: true }), 'missing');
  assert.equal(ADMIN_AUTH_MESSAGES.mfa_invalid.includes('incorrect'), true);
  assert.equal(ADMIN_AUTH_MESSAGES.mfa_expired.includes('expired'), true);
});

test('email MFA can be resent and a non-email method cannot', () => {
  const base = {
    found: true,
    consumed: false,
    resendCount: 0,
    maxResends: 3,
    sentAt: now - 60_000,
    now,
    cooldownMs: 30_000
  };
  assert.equal(classifyMfaResend({ ...base, method: 'email' }), 'ok');
  assert.equal(classifyMfaResend({ ...base, method: 'totp' }), 'unsupported');
  assert.equal(classifyMfaResend({ ...base, method: 'email', sentAt: now - 1_000 }), 'cooldown');
  assert.equal(classifyMfaResend({ ...base, method: 'email', resendCount: 3 }), 'limited');
});

test('protected admin access follows the admin session, not a merchant role', () => {
  assert.equal(
    classifyAdminSession({
      session: { expiresAt: now + 1_000, role: 'admin', isActive: true, isVerified: true },
      now
    }),
    'ok'
  );
  assert.equal(classifyAdminSession({ session: null, now }), 'missing');
  assert.equal(
    classifyAdminSession({
      session: { expiresAt: now - 1, role: 'admin', isActive: true, isVerified: true },
      now
    }),
    'expired'
  );
  assert.equal(
    classifyAdminSession({
      session: { expiresAt: now + 1_000, role: 'user', isActive: true, isVerified: true },
      now
    }),
    'unauthorized'
  );
  assert.equal(adminSessionRedirect('ok'), null);
  assert.equal(adminSessionRedirect('expired'), '/admin/login?reason=expired');
  assert.equal(adminSessionRedirect('unauthorized'), '/admin/login?reason=denied');
  assert.equal(adminSessionRedirect('missing'), '/admin/login');
});

test('login does not honor open redirects or unknown notices', () => {
  assert.equal(safeAdminPath(undefined), ADMIN_HOME_PATH);
  assert.equal(safeAdminPath('https://evil.example/admin'), ADMIN_HOME_PATH);
  assert.equal(safeAdminPath('//evil.example'), ADMIN_HOME_PATH);
  assert.equal(safeAdminPath('/dashboard'), ADMIN_HOME_PATH);
  assert.equal(safeAdminPath('/admin/login'), ADMIN_HOME_PATH);
  assert.equal(safeAdminPath('/admin/users'), '/admin/users');
  assert.equal(adminLoginNotice('expired')?.includes('expired'), true);
  assert.equal(adminLoginNotice('https://evil.example'), undefined);
  assert.equal(adminLoginNotice(null), undefined);
});

test('there is no public registration and no remember-device policy', () => {
  assert.equal(adminAuthOffersRegistration(), false);
  assert.equal(ADMIN_REMEMBER_DEVICE_SUPPORTED, false);
});

test('admin cookies are HttpOnly and network failures stay retryable', () => {
  const cookie = adminCookieOptions(true, 60);
  assert.equal(cookie.httpOnly, true);
  assert.equal(cookie.sameSite, 'lax');
  assert.equal(cookie.secure, true);
  assert.equal(cookie.path, '/');
  assert.equal(adminTransportIsSecure('https://nabdew.com'), true);
  assert.equal(adminTransportIsSecure('http://localhost:3000'), false);
  assert.equal(adminAuthHttpStatus({ ok: false, code: 'invalid_credentials' }), 401);
  assert.equal(adminAuthHttpStatus({ ok: false, code: 'unauthorized' }), 403);
  assert.equal(adminAuthHttpStatus({ ok: false, code: 'unavailable' }), 503);
  assert.equal(adminAuthHttpStatus({ ok: false, code: 'rate_limited' }), 429);
  assert.equal(adminAuthHttpStatus({ ok: true, status: 'mfa_required' }), 200);
  assert.match(ADMIN_AUTH_MESSAGES.unavailable, /try again/i);
});

test('client IP is bounded and email hints do not reveal the whole mailbox', () => {
  assert.equal(clientIp('203.0.113.5, 10.0.0.1', null), '203.0.113.5');
  assert.equal(clientIp('x'.repeat(80), null), undefined);
  assert.equal(maskEmail('admin@nabdew.local'), 'a•••@nabdew.local');
});
