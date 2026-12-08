import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  ADMIN_AUTH_MESSAGES,
  ADMIN_HOME_PATH,
  ADMIN_LOGIN_PATH,
  ADMIN_MFA_PATH,
  ADMIN_REMEMBER_DEVICE_SUPPORTED,
  adminAuthHttpStatus,
  adminAuthOffersRegistration,
  adminCookieOptions,
  adminLoginNotice,
  adminSessionRedirect,
  classifyAdminLogin,
  classifyAdminSession,
  classifyMfaAttempt,
  safeAdminPath
} from '@nabdew/shared/adminAuthPolicy';
import {
  ADMIN_SESSION_END_PATH,
  adminPortalEntry,
  applyMfaPaste,
  authSubmitLabel,
  digitsAfterChange,
  formatMfaExpiry,
  mfaArrowFocus,
  mfaBackspace,
  mfaExpiryProvided,
  mfaScreenEntry,
  mfaUsesDigitCode,
  passwordFieldType,
  readMfaCode,
  showMfaResend,
  validateAdminCredentials,
  validateMfaCode
} from './admin-auth.validation';

const here = dirname(fileURLToPath(import.meta.url));
const admin = { role: 'admin' as const, isActive: true, isVerified: true };
const now = Date.parse('2026-12-07T12:00:00.000Z');

function form(entries: Record<string, string>, digits?: string[]) {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  for (const digit of digits ?? []) data.append('digit', digit);
  return data;
}

function source(relative: string) {
  return readFileSync(join(here, relative), 'utf8');
}

test('accepts a normal email and rejects an invalid one', () => {
  assert.equal(validateAdminCredentials({ email: 'admin@nabdew.local', password: 'secret' }), null);
  assert.equal(
    validateAdminCredentials({ email: 'not-an-email', password: 'secret' })?.email,
    'Enter a valid email address.'
  );
});

test('an empty password is rejected on its own', () => {
  assert.equal(
    validateAdminCredentials({ email: 'admin@nabdew.local', password: '' })?.password,
    'Enter your password.'
  );
});

test('password visibility and the submit label follow the control state', () => {
  assert.equal(passwordFieldType(false), 'password');
  assert.equal(passwordFieldType(true), 'text');
  assert.equal(authSubmitLabel(false, 'Sign in', 'Signing in…'), 'Sign in');
  assert.equal(authSubmitLabel(true, 'Sign in', 'Signing in…'), 'Signing in…');
  assert.equal(authSubmitLabel(true, 'Verify code', 'Verifying…'), 'Verifying…');
});

test('invalid credentials stay generic and do not reveal an account', () => {
  const unknown = classifyAdminLogin({ passwordMatches: false, account: null });
  const wrong = classifyAdminLogin({ passwordMatches: false, account: admin });
  assert.deepEqual(unknown, { status: 'invalid_credentials' });
  assert.deepEqual(wrong, unknown);
  assert.equal(adminAuthHttpStatus({ ok: false, code: 'invalid_credentials' }), 401);
  assert.doesNotMatch(
    ADMIN_AUTH_MESSAGES.invalid_credentials,
    /not found|does not exist|no account/i
  );
});

test('a merchant account is denied even with the right password', () => {
  assert.equal(
    classifyAdminLogin({
      passwordMatches: true,
      account: { role: 'user', isActive: true, isVerified: true }
    }).status,
    'unauthorized'
  );
  assert.equal(adminAuthHttpStatus({ ok: false, code: 'unauthorized' }), 403);
  assert.equal(
    classifyAdminSession({
      session: { expiresAt: now + 1_000, role: 'user', isActive: true, isVerified: true },
      now
    }),
    'unauthorized'
  );
  assert.equal(adminSessionRedirect('unauthorized'), '/admin/login?reason=denied');
});

test('valid admin credentials require MFA before a session exists', () => {
  assert.deepEqual(classifyAdminLogin({ passwordMatches: true, account: admin }), {
    status: 'mfa_required'
  });
  assert.equal(mfaScreenEntry({ signedIn: false, hasChallenge: true }), null);
  assert.equal(ADMIN_MFA_PATH, '/admin/verify-mfa');
});

test('network failures stay retryable', () => {
  assert.equal(adminAuthHttpStatus({ ok: false, code: 'unavailable' }), 503);
  assert.match(ADMIN_AUTH_MESSAGES.unavailable, /try again/i);
});

test('MFA codes reject the wrong length and accept six digits', () => {
  assert.equal(validateMfaCode('123456'), null);
  assert.equal(validateMfaCode('')?.code, 'Enter the 6-digit verification code.');
  assert.ok(validateMfaCode('12345'));
  assert.equal(
    classifyMfaAttempt({
      found: true,
      consumed: false,
      expiresAt: now + 60_000,
      attempts: 0,
      maxAttempts: 5,
      codeMatches: false,
      now
    }),
    'invalid'
  );
  assert.match(ADMIN_AUTH_MESSAGES.mfa_invalid, /incorrect/i);
});

test('an expired MFA code has its own recovery copy', () => {
  assert.equal(
    classifyMfaAttempt({
      found: true,
      consumed: false,
      expiresAt: now - 1,
      attempts: 0,
      maxAttempts: 5,
      codeMatches: true,
      now
    }),
    'expired'
  );
  assert.match(ADMIN_AUTH_MESSAGES.mfa_expired, /expired/i);
  assert.match(ADMIN_AUTH_MESSAGES.mfa_expired, /new one/i);
});

test('a successful MFA decision is distinct from a failed one', () => {
  assert.equal(
    classifyMfaAttempt({
      found: true,
      consumed: false,
      expiresAt: now + 60_000,
      attempts: 0,
      maxAttempts: 5,
      codeMatches: true,
      now
    }),
    'ok'
  );
});

test('protected admin routes follow the admin session', () => {
  assert.equal(adminPortalEntry('ok'), null);
  assert.equal(adminPortalEntry('missing'), ADMIN_LOGIN_PATH);
  assert.equal(adminPortalEntry('expired'), ADMIN_SESSION_END_PATH);
  assert.equal(adminPortalEntry('unauthorized'), ADMIN_SESSION_END_PATH);
  assert.equal(adminSessionRedirect('expired'), '/admin/login?reason=expired');
  assert.equal(adminSessionRedirect('missing'), ADMIN_LOGIN_PATH);
  assert.match(adminLoginNotice('expired') ?? '', /expired/i);
  assert.equal(adminLoginNotice('https://evil.example'), undefined);
});

test('login never follows an open redirect', () => {
  assert.equal(safeAdminPath('https://evil.example/admin'), ADMIN_HOME_PATH);
  assert.equal(safeAdminPath('//evil.example'), ADMIN_HOME_PATH);
  assert.equal(safeAdminPath('/dashboard'), ADMIN_HOME_PATH);
  assert.equal(safeAdminPath('/admin/login'), ADMIN_HOME_PATH);
  assert.equal(mfaScreenEntry({ signedIn: true, hasChallenge: false }), ADMIN_HOME_PATH);
  assert.equal(
    mfaScreenEntry({ signedIn: false, hasChallenge: false }),
    `${ADMIN_LOGIN_PATH}?reason=mfa`
  );
});

test('there is no public registration and no remember-device option', () => {
  assert.equal(adminAuthOffersRegistration(), false);
  assert.equal(ADMIN_REMEMBER_DEVICE_SUPPORTED, false);
  const screens = [
    '../../components/admin-auth/AdminLoginForm.tsx',
    '../../components/admin-auth/AdminMfaForm.tsx',
    '../../components/admin-auth/AdminAuthLayout.tsx',
    '../../components/admin-auth/AdminAuthBranding.tsx',
    '../../app/admin/login/page.tsx',
    '../../app/admin/verify-mfa/page.tsx',
    '../../app/admin/(portal)/page.tsx'
  ]
    .map(source)
    .join('\n');
  assert.doesNotMatch(
    screens,
    /\/register|sign up|create account|continue with|accounts\.google|github\.com/i
  );
  assert.match(
    source('../../components/admin-auth/AdminLoginForm.tsx'),
    /ADMIN_REMEMBER_DEVICE_SUPPORTED \?/
  );
});

test('admin cookies stay HttpOnly and the UI does not keep secrets in web storage', () => {
  const cookie = adminCookieOptions(true, 60);
  assert.equal(cookie.httpOnly, true);
  assert.equal(cookie.secure, true);
  assert.equal(cookie.sameSite, 'lax');
  const implementation = [
    '../../lib/admin-auth/admin-auth.service.ts',
    '../../features/admin-auth/actions.ts',
    '../../components/admin-auth/AdminLoginForm.tsx',
    '../../components/admin-auth/AdminMfaForm.tsx'
  ]
    .map(source)
    .join('\n');
  assert.doesNotMatch(implementation, /localStorage|sessionStorage/);
  assert.doesNotMatch(implementation, /console\.(log|debug|info|warn)/);
  assert.match(implementation, /loginWithPassword/);
  assert.match(implementation, /verifyWithCode/);
  assert.doesNotMatch(implementation, /signInEmail|signUpEmail/);
});

test('the password control exposes show and hide labels', () => {
  const password = source('../../components/admin-auth/PasswordInput.tsx');
  assert.match(password, /Show password/);
  assert.match(password, /Hide password/);
  assert.match(password, /passwordFieldType/);
  const button = source('../../components/admin-auth/AuthLoadingButton.tsx');
  assert.match(button, /disabled=\{locked\}/);
  assert.match(button, /authSubmitLabel/);
});

test('pasted and typed MFA digits stay in six boxes', () => {
  const empty = ['', '', '', '', '', ''];
  assert.deepEqual(applyMfaPaste('12 34-56'), ['1', '2', '3', '4', '5', '6']);
  assert.deepEqual(digitsAfterChange(empty, 0, '123456'), {
    digits: ['1', '2', '3', '4', '5', '6'],
    focus: 5
  });
  assert.deepEqual(digitsAfterChange(['1', '', '', '', '', ''], 0, '12'), {
    digits: ['2', '', '', '', '', ''],
    focus: 1
  });
  assert.deepEqual(mfaBackspace(['1', '2', '', '', '', ''], 1), {
    digits: ['1', '', '', '', '', ''],
    focus: 1
  });
  assert.deepEqual(mfaBackspace(['1', '', '', '', '', ''], 1), {
    digits: ['', '', '', '', '', ''],
    focus: 0
  });
  assert.equal(mfaArrowFocus(2, 'ArrowLeft', 6), 1);
  assert.equal(mfaArrowFocus(2, 'ArrowRight', 6), 3);
  assert.equal(mfaArrowFocus(2, 'Home', 6), 0);
  assert.equal(mfaArrowFocus(2, 'End', 6), 5);
  assert.equal(mfaArrowFocus(2, 'a', 6), null);
});

test('the submitted code prefers the hidden field and falls back to the boxes', () => {
  assert.equal(readMfaCode(form({ code: '123456' }, ['9', '9', '9', '9', '9', '9'])), '123456');
  assert.equal(readMfaCode(form({ code: '' }, ['1', '2', '3', '4', '5', '6'])), '123456');
  assert.equal(readMfaCode(form({ code: '12-34' })), '1234');
});

test('expiry copy appears only when the backend sent a real timestamp', () => {
  assert.equal(mfaExpiryProvided(''), false);
  assert.equal(mfaExpiryProvided('not-a-date'), false);
  assert.equal(mfaExpiryProvided('2026-12-07T12:05:00.000Z'), true);
  assert.deepEqual(formatMfaExpiry('2026-12-07T12:05:00.000Z', now, true), {
    expired: false,
    label: 'Code expires in 5:00'
  });
  assert.equal(formatMfaExpiry('2026-12-07T11:59:00.000Z', now, true)?.expired, true);
  assert.match(
    formatMfaExpiry('2026-12-07T11:59:00.000Z', now, false)?.label ?? '',
    /Sign in again/
  );
  assert.equal(formatMfaExpiry('not-a-date'), null);
});

test('resend is offered for email delivery and withheld otherwise', () => {
  assert.equal(showMfaResend('email', true), true);
  assert.equal(showMfaResend('email', false), false);
  assert.equal(showMfaResend('totp', true), false);
  assert.equal(mfaUsesDigitCode('email'), true);
  assert.equal(mfaUsesDigitCode('totp'), true);
  assert.equal(mfaUsesDigitCode('push'), false);
});
