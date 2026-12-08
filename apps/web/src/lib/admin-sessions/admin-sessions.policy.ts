import type {
  AdminSessionList,
  AdminSessionView,
  PendingSessionAction,
  ReauthOutcome,
  SessionFailureCode,
  SessionMutationResult
} from './admin-sessions.types';

export const SESSION_EXPIRED_PATH = '/login';

export const SESSION_MESSAGES = {
  reauth:
    'Confirm your password to continue. This session is no longer fresh enough for this action.',
  unavailable: 'We could not reach the session service. Check your connection and try again.',
  forbidden: 'You do not have access to these sessions.',
  unauthenticated: 'Your session has ended. Sign in again.',
  rejected: 'The session could not be revoked. The list has been refreshed.',
  revokeSuccess: 'That session was signed out.',
  revokeOthersSuccess: 'Other sessions were signed out.',
  currentBlocked: 'This device stays signed in. Use Sign out to end the current session.',
  empty: "You're only signed in on this device.",
  passwordRequired: 'Enter your password.',
  passwordRejected: 'We could not confirm that password.',
  notFound: 'That session is no longer active.'
} as const;

export interface RawAuthSession {
  id: string;
  token: string;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export function classifySessionResponse(status: number, body: unknown): SessionFailureCode | null {
  if (status >= 200 && status < 300) return null;
  const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const nested =
    record.error && typeof record.error === 'object'
      ? (record.error as Record<string, unknown>)
      : undefined;
  const code =
    typeof record.code === 'string'
      ? record.code
      : typeof nested?.code === 'string'
        ? nested.code
        : '';
  if (code === 'SESSION_NOT_FRESH' || code === 'SESSION_EXPIRED') return 'reauth_required';
  if (status === 401) return 'unauthenticated';
  if (status === 403) return 'forbidden';
  return 'unavailable';
}

/**
 * A wrong password comes back as 401. That belongs to the password attempt,
 * so it must not be treated as the current session ending.
 */
export function reauthAttemptFailure(status: number, body: unknown): SessionFailureCode {
  return classifySessionResponse(status, body) === 'reauth_required'
    ? 'reauth_required'
    : 'rejected';
}

export function messageForSessionFailure(code: SessionFailureCode): string {
  if (code === 'reauth_required') return SESSION_MESSAGES.reauth;
  if (code === 'unauthenticated') return SESSION_MESSAGES.unauthenticated;
  if (code === 'forbidden') return SESSION_MESSAGES.forbidden;
  if (code === 'rejected') return SESSION_MESSAGES.rejected;
  return SESSION_MESSAGES.unavailable;
}

/** Expired sessions leave through the existing login route. No caller-supplied return URL. */
export function sessionFailureRedirect(code: SessionFailureCode): string | null {
  if (code === 'unauthenticated') return SESSION_EXPIRED_PATH;
  return null;
}

export function describeUserAgent(userAgent: string | null | undefined): {
  browser: string | null;
  os: string | null;
  device: string | null;
} {
  const ua = userAgent?.trim() ?? '';
  if (!ua) return { browser: null, os: null, device: null };

  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\/|Opera/.test(ua)
      ? 'Opera'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Chrome\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua) && /Version\//.test(ua)
            ? 'Safari'
            : null;

  const os = /Windows NT/.test(ua)
    ? 'Windows'
    : /Android/.test(ua)
      ? 'Android'
      : /iPhone|iPad/.test(ua)
        ? 'iOS'
        : /Mac OS X/.test(ua)
          ? 'macOS'
          : /CrOS/.test(ua)
            ? 'ChromeOS'
            : /Linux/.test(ua)
              ? 'Linux'
              : null;

  const device = /iPad|Tablet/.test(ua)
    ? 'Tablet'
    : /Mobile|iPhone/.test(ua)
      ? 'Mobile'
      : browser || os
        ? 'Desktop'
        : null;

  return { browser, os, device };
}

export function sessionTitle(
  session: Pick<AdminSessionView, 'browser' | 'os' | 'userAgent'>
): string {
  const parts = [session.browser, session.os].filter(Boolean);
  if (parts.length > 0) return parts.join(' on ');
  if (session.userAgent) return 'Unrecognized device';
  return 'Device details not provided';
}

function textOrNull(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

/** The unspecified address is not a client address, so the UI treats it as absent. */
function presentableIp(value: unknown): string | null {
  const text = textOrNull(value);
  if (!text) return null;
  const normalized = text.toLowerCase();
  if (normalized === '::' || normalized === '0.0.0.0') return null;
  const hextets = normalized.split(':');
  if (hextets.length === 8 && hextets.every((part) => /^0+$/.test(part))) return null;
  return text;
}

function timeOrNull(value: unknown): string | null {
  if (typeof value !== 'string' && !(value instanceof Date)) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

/** Drops the session token. The browser only receives the session id. */
export function toSessionView(row: RawAuthSession, currentToken: string): AdminSessionView | null {
  const createdAt = timeOrNull(row.createdAt);
  const updatedAt = timeOrNull(row.updatedAt);
  const expiresAt = timeOrNull(row.expiresAt);
  if (!row.id || !createdAt || !updatedAt || !expiresAt) return null;
  const agent = describeUserAgent(row.userAgent);
  return {
    id: row.id,
    current: row.token === currentToken,
    ipAddress: presentableIp(row.ipAddress),
    userAgent: textOrNull(row.userAgent),
    browser: agent.browser,
    os: agent.os,
    device: agent.device,
    createdAt,
    updatedAt,
    expiresAt,
    status: 'active'
  };
}

export function partitionSessions(rows: RawAuthSession[], currentToken: string): AdminSessionList {
  const views = rows.flatMap((row) => {
    const view = toSessionView(row, currentToken);
    return view ? [view] : [];
  });
  return {
    current: views.find((view) => view.current) ?? null,
    others: views.filter((view) => !view.current),
    refreshedAt: new Date().toISOString()
  };
}

export function individualRevokeAllowed(session: Pick<AdminSessionView, 'current'>): boolean {
  return !session.current;
}

/** Confirmation alone is not enough. The current session is never revoked here. */
export function shouldRevoke(
  confirmed: boolean,
  session: Pick<AdminSessionView, 'current'>
): boolean {
  return confirmed && individualRevokeAllowed(session);
}

/** The revoke-other response has no count unless the backend sends one. */
export function revokedCount(body: unknown): number | null {
  if (!body || typeof body !== 'object' || !('revoked' in body)) return null;
  const value = (body as { revoked?: unknown }).revoked;
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

export function otherSessionsEmpty(list: Pick<AdminSessionList, 'others'>): boolean {
  return list.others.length === 0;
}

export function actionAfterReauth(outcome: ReauthOutcome): 'run' | 'hold' | 'clear' {
  if (outcome === 'ok') return 'run';
  if (outcome === 'failed') return 'hold';
  return 'clear';
}

export function beginSubmission(inFlight: boolean): boolean {
  return !inFlight;
}

export function revokeConfirmCopy(title: string): { title: string; description: string } {
  return {
    title: `Sign out ${title}?`,
    description: `${title} will need to authenticate again before it can use the administration workspace.`
  };
}

export function revokeOthersCopy(): { title: string; description: string } {
  return {
    title: 'Sign out other sessions?',
    description:
      'Every other active session for this account will be revoked. This device stays signed in.'
  };
}

export function listFromMutation(
  result: SessionMutationResult,
  previous: AdminSessionList
): AdminSessionList {
  if (!result.ok) return result.sessions ?? previous;
  if ('sessions' in result && result.sessions === null)
    return withoutRemoved(previous, result.removedIds);
  return { current: result.current, others: result.others, refreshedAt: result.refreshedAt };
}

export function withoutRemoved(list: AdminSessionList, removedIds: string[]): AdminSessionList {
  const removed = new Set(removedIds);
  return {
    current: list.current && !removed.has(list.current.id) ? list.current : null,
    others: list.others.filter((session) => !removed.has(session.id)),
    refreshedAt: list.refreshedAt
  };
}

export function isPendingAction(value: PendingSessionAction | null): value is PendingSessionAction {
  return value !== null;
}
