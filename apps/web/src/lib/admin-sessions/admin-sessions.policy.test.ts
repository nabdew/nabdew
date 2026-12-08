import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import {
  SESSION_EXPIRED_PATH,
  SESSION_MESSAGES,
  actionAfterReauth,
  beginSubmission,
  classifySessionResponse,
  reauthAttemptFailure,
  describeUserAgent,
  individualRevokeAllowed,
  listFromMutation,
  otherSessionsEmpty,
  partitionSessions,
  revokedCount,
  revokeOthersCopy,
  sessionFailureRedirect,
  sessionTitle,
  shouldRevoke,
  toSessionView,
  type RawAuthSession
} from './admin-sessions.policy';
import type { AdminSessionList } from './admin-sessions.types';

const created = '2026-01-01T00:00:00.000Z';
const updated = '2026-01-02T15:04:00.000Z';
const expires = '2026-01-08T00:00:00.000Z';

function row(overrides: Partial<RawAuthSession> = {}): RawAuthSession {
  return {
    id: 'session-a',
    token: 'secret-token-a',
    createdAt: created,
    updatedAt: updated,
    expiresAt: expires,
    ...overrides
  };
}

const chromeWindows =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const iphone =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

function list(): AdminSessionList {
  return {
    current: {
      id: 'current',
      current: true,
      ipAddress: null,
      userAgent: null,
      browser: null,
      os: null,
      device: null,
      createdAt: created,
      updatedAt: updated,
      expiresAt: expires,
      status: 'active'
    },
    others: [
      {
        id: 'other',
        current: false,
        ipAddress: '203.0.113.8',
        userAgent: chromeWindows,
        browser: 'Chrome',
        os: 'Windows',
        device: 'Desktop',
        createdAt: created,
        updatedAt: updated,
        expiresAt: expires,
        status: 'active'
      }
    ],
    refreshedAt: updated
  };
}

test('sessions load into a current session and the other sessions', () => {
  const sessions = partitionSessions(
    [
      row(),
      row({
        id: 'session-b',
        token: 'secret-token-b',
        userAgent: chromeWindows,
        ipAddress: '203.0.113.8'
      })
    ],
    'secret-token-a'
  );

  assert.equal(sessions.current?.id, 'session-a');
  assert.equal(sessions.current?.current, true);
  assert.equal(sessions.others.length, 1);
  assert.equal(sessions.others[0]?.id, 'session-b');
  assert.equal(sessions.others[0]?.browser, 'Chrome');
  assert.equal(sessions.others[0]?.os, 'Windows');
  assert.equal(sessions.others[0]?.device, 'Desktop');
  assert.equal(sessions.others[0]?.ipAddress, '203.0.113.8');
  assert.equal(JSON.stringify(sessions).includes('secret-token'), false);
});

test('an unspecified address is not shown as a client IP', () => {
  const view = toSessionView(
    row({ ipAddress: '0000:0000:0000:0000:0000:0000:0000:0000' }),
    'other-token'
  );
  assert.equal(view?.ipAddress, null);
  assert.equal(
    toSessionView(row({ ipAddress: '203.0.113.9' }), 'other-token')?.ipAddress,
    '203.0.113.9'
  );
});

test('missing optional metadata stays empty instead of being invented', () => {
  const view = toSessionView(row({ userAgent: null, ipAddress: '  ' }), 'secret-token-a');
  assert.ok(view);
  assert.equal(view.browser, null);
  assert.equal(view.os, null);
  assert.equal(view.device, null);
  assert.equal(view.ipAddress, null);
  assert.equal(view.userAgent, null);
  assert.equal(sessionTitle(view), 'Device details not provided');
  assert.equal('location' in view, false);
});

test('an unrecognized browser string is not turned into a device guess', () => {
  const view = toSessionView(row({ userAgent: 'curl/8.0.0' }), 'other-token');
  assert.ok(view);
  assert.equal(view.browser, null);
  assert.equal(view.os, null);
  assert.equal(view.device, null);
  assert.equal(sessionTitle(view), 'Unrecognized device');
});

test('a phone user agent only fills the fields its tokens support', () => {
  const agent = describeUserAgent(iphone);
  assert.deepEqual(agent, { browser: 'Safari', os: 'iOS', device: 'Mobile' });
});

test('no other sessions is the empty state', () => {
  const sessions = partitionSessions([row()], 'secret-token-a');
  assert.equal(otherSessionsEmpty(sessions), true);
  assert.equal(SESSION_MESSAGES.empty, "You're only signed in on this device.");
  assert.ok(sessions.current);
});

test('individual revocation waits for confirmation and never targets the current session', () => {
  assert.equal(shouldRevoke(false, { current: false }), false);
  assert.equal(shouldRevoke(true, { current: true }), false);
  assert.equal(individualRevokeAllowed({ current: true }), false);
  assert.equal(shouldRevoke(true, { current: false }), true);
});

test('a failed revocation does not claim the session is gone', () => {
  const previous = list();
  const next = listFromMutation(
    { ok: false, code: 'rejected', message: SESSION_MESSAGES.rejected },
    previous
  );
  assert.deepEqual(next, previous);
});

test('a confirmed revocation removes that session and a failed refresh keeps the removal', () => {
  const previous = list();
  const refreshed = listFromMutation(
    {
      ok: true,
      message: SESSION_MESSAGES.revokeSuccess,
      current: previous.current,
      others: [],
      refreshedAt: '2026-01-03T00:00:00.000Z'
    },
    previous
  );
  assert.equal(refreshed.others.length, 0);
  assert.equal(refreshed.current?.id, 'current');

  const partial = listFromMutation(
    {
      ok: true,
      message: SESSION_MESSAGES.revokeSuccess,
      sessions: null,
      removedIds: ['other'],
      refresh: { code: 'unavailable', message: SESSION_MESSAGES.unavailable }
    },
    previous
  );
  assert.equal(partial.others.length, 0);
  assert.equal(partial.current?.id, 'current');
});

test('bulk revocation keeps the current session and does not invent a count', () => {
  const copy = revokeOthersCopy();
  assert.match(copy.description, /This device stays signed in/);
  assert.equal(revokedCount({ status: true }), null);
  assert.equal(revokedCount({ status: true, revoked: 2 }), 2);
  const previous = list();
  const next = listFromMutation(
    {
      ok: true,
      message: SESSION_MESSAGES.revokeOthersSuccess,
      current: previous.current,
      others: [],
      refreshedAt: previous.refreshedAt
    },
    previous
  );
  assert.equal(next.current?.id, 'current');
  assert.equal(next.others.length, 0);
});

test('a second submission is refused while one is in flight', () => {
  assert.equal(beginSubmission(true), false);
  assert.equal(beginSubmission(false), true);
});

test('reauthentication is required only for the fresh-session errors', () => {
  assert.equal(
    classifySessionResponse(403, { code: 'SESSION_NOT_FRESH', message: 'Session is not fresh' }),
    'reauth_required'
  );
  assert.equal(
    classifySessionResponse(403, {
      code: 'SESSION_EXPIRED',
      message: 'Session expired. Re-authenticate to perform this action.'
    }),
    'reauth_required'
  );
  assert.equal(
    classifySessionResponse(401, { code: 'UNAUTHORIZED', message: 'Unauthorized' }),
    'unauthenticated'
  );
  assert.equal(
    classifySessionResponse(403, { code: 'FORBIDDEN', message: 'Forbidden' }),
    'forbidden'
  );
  assert.equal(classifySessionResponse(503, {}), 'unavailable');
  assert.equal(classifySessionResponse(200, []), null);
});

test('a rejected password does not end the current session', () => {
  assert.equal(
    reauthAttemptFailure(401, {
      code: 'INVALID_EMAIL_OR_PASSWORD',
      message: 'Invalid email or password'
    }),
    'rejected'
  );
  assert.equal(
    reauthAttemptFailure(403, { code: 'SESSION_NOT_FRESH', message: 'Session is not fresh' }),
    'reauth_required'
  );
});

test('reauthentication success resumes, and failure or cancellation does not', () => {
  assert.equal(actionAfterReauth('ok'), 'run');
  assert.equal(actionAfterReauth('failed'), 'hold');
  assert.equal(actionAfterReauth('cancelled'), 'clear');
});

test('an ended session redirects to the fixed login path', () => {
  assert.equal(sessionFailureRedirect('unauthenticated'), '/login');
  assert.equal(SESSION_EXPIRED_PATH, '/login');
  assert.equal(sessionFailureRedirect('forbidden'), null);
  assert.equal(sessionFailureRedirect('reauth_required'), null);
  assert.equal(SESSION_EXPIRED_PATH.includes('?'), false);
});

test('dialogs name themselves, and the client never stores secrets', () => {
  const root = new URL('../../', import.meta.url);
  const shell = readFileSync(new URL('components/admin-sessions/SessionDialog.tsx', root), 'utf8');
  assert.match(shell, /aria-labelledby/);
  assert.match(shell, /onCancel/);
  assert.match(shell, /showModal/);
  const dialogs = [
    'RevokeSessionDialog.tsx',
    'RevokeAllSessionsDialog.tsx',
    'ReauthenticationDialog.tsx'
  ];
  for (const name of dialogs) {
    const source = readFileSync(new URL(`components/admin-sessions/${name}`, root), 'utf8');
    assert.match(source, /aria-labelledby|titleId=/);
    assert.match(source, /Cancel/);
    assert.match(source, /Confirm/);
    assert.match(source, /autoFocus/);
  }

  const files = [
    ...readdirSync(new URL('components/admin-sessions', root)).map(
      (name) => `components/admin-sessions/${name}`
    ),
    'lib/admin-sessions/admin-sessions.service.ts',
    'features/admin-sessions/actions.ts',
    'app/(workspace)/admin/settings/sessions/page.tsx'
  ];
  for (const file of files) {
    const source = readFileSync(new URL(file, root), 'utf8');
    assert.equal(source.includes('localStorage'), false, file);
    assert.equal(source.includes('sessionStorage'), false, file);
    assert.equal(source.includes('console.log'), false, file);
  }

  const page = readFileSync(
    new URL('app/(workspace)/admin/settings/sessions/page.tsx', root),
    'utf8'
  );
  assert.match(page, /requireIdentity\('admin'\)/);
  assert.match(page, /SESSION_EXPIRED_PATH|sessionFailureRedirect\('unauthenticated'\)/);
  assert.doesNotMatch(page, /searchParams/);

  const current = readFileSync(
    new URL('components/admin-sessions/CurrentSessionCard.tsx', root),
    'utf8'
  );
  assert.doesNotMatch(current, /Revoke session/);
});
