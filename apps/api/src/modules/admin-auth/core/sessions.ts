import { createAuditor, type Auditor } from './auditor';
import type { AdminPrincipal } from './engine';
import { AdminAuthError } from './errors';
import type { AdminAuthStore, AuditSink } from './store';
import type { Throttle, ThrottleRule } from './throttle';
import type { RequestContext, SessionRecord, SessionStatus } from './types';
import { describeUserAgent, presentableIp } from './user-agent';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AdminSessionPolicy {
  sessionIdleMs: number;
  /** Session-management mutations per admin, to bound abuse from a hijacked session. */
  mutationsPerAdmin: ThrottleRule;
}

/** Everything the session list exposes. No token, hash, or credential. */
export interface AdminSessionView {
  id: string;
  current: boolean;
  status: SessionStatus;
  device: string | null;
  browser: string | null;
  operatingSystem: string | null;
  ipAddress: string | null;
  /** No trusted geolocation source is configured, so this is always null. */
  location: null;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  idleExpiresAt: string;
  mfaVerifiedAt: string;
}

export interface RevokeResult {
  /** False when the session was already inactive (idempotent repeat). */
  revoked: boolean;
  /** The caller's own session was revoked: the cookie must be cleared. */
  currentSessionRevoked: boolean;
}

interface Deps {
  store: AdminAuthStore;
  audit: AuditSink;
  throttle: Throttle;
  policy: AdminSessionPolicy;
  now?: () => Date;
  onAuditError?: (error: unknown) => void;
}

/**
 * The authenticated administrator's view of their own sessions. Every method
 * takes the principal resolved by AdminSessionGuard; no admin id or "current
 * session" id is ever read from the request.
 */
export class AdminSessionManager {
  private readonly store: AdminAuthStore;
  private readonly throttle: Throttle;
  private readonly policy: AdminSessionPolicy;
  private readonly now: () => Date;
  private readonly audit: Auditor;

  constructor(deps: Deps) {
    this.store = deps.store;
    this.throttle = deps.throttle;
    this.policy = deps.policy;
    this.now = deps.now ?? (() => new Date());
    this.audit = createAuditor(deps.audit, this.now, deps.onAuditError);
  }

  async list(
    principal: AdminPrincipal
  ): Promise<{ currentSessionId: string; sessions: AdminSessionView[] }> {
    const now = this.now();
    const rows = await this.store.listActiveSessions(
      principal.adminId,
      now,
      new Date(now.getTime() - this.policy.sessionIdleMs)
    );
    const sessions = rows
      .filter((row) => row.adminId === principal.adminId)
      .map((row) => this.view(row, principal.session.id))
      .sort(
        (a, b) =>
          Number(b.current) - Number(a.current) || b.lastActiveAt.localeCompare(a.lastActiveAt)
      );
    return { currentSessionId: principal.session.id, sessions };
  }

  /**
   * Revoke one of the caller's sessions. Unknown ids and other admins' ids
   * both answer 404 `session_not_found`, so the response never reveals whether
   * someone else's session exists. Revoking the current session is allowed and
   * behaves like logout.
   */
  async revoke(
    principal: AdminPrincipal,
    sessionId: string,
    ctx: RequestContext
  ): Promise<RevokeResult> {
    await this.limit(principal, ctx);
    if (!UUID.test(sessionId)) throw new AdminAuthError('session_not_found');

    const current = sessionId.toLowerCase() === principal.session.id.toLowerCase();
    const outcome = await this.store.revokeOwnedSession(
      principal.adminId,
      sessionId,
      current ? 'logout' : 'revoked_by_admin',
      this.now()
    );

    if (outcome === 'foreign') {
      await this.audit('session_revoke_denied', 'failure', ctx, {
        adminId: principal.adminId,
        actor: `session:${principal.session.id}`,
        reason: 'not_owner'
      });
      await this.audit('suspicious_activity', 'failure', ctx, {
        adminId: principal.adminId,
        sessionId: principal.session.id,
        reason: 'foreign_session_revoke_attempt'
      });
      throw new AdminAuthError('session_not_found');
    }
    if (outcome === 'not_found') throw new AdminAuthError('session_not_found');

    if (outcome === 'revoked') {
      await this.audit(current ? 'logout' : 'session_revoked', 'success', ctx, {
        adminId: principal.adminId,
        sessionId,
        actor: `session:${principal.session.id}`,
        reason: current ? 'current_session' : 'revoked_by_admin'
      });
    }
    return { revoked: outcome === 'revoked', currentSessionRevoked: current };
  }

  /** Revoke every other session of the caller, atomically keeping the current one. */
  async revokeOthers(
    principal: AdminPrincipal,
    ctx: RequestContext
  ): Promise<{ revokedCount: number }> {
    await this.limit(principal, ctx);
    const now = this.now();
    const count = await this.store.revokeOtherSessions(
      principal.adminId,
      principal.session.id,
      'revoked_by_admin_bulk',
      now,
      new Date(now.getTime() - this.policy.sessionIdleMs)
    );
    // The current session lapsed or was revoked in the meantime: nothing was
    // changed, and the caller is no longer authenticated.
    if (count === null) throw new AdminAuthError('unauthenticated');

    await this.audit('sessions_revoked_bulk', 'success', ctx, {
      adminId: principal.adminId,
      sessionId: principal.session.id,
      reason: `revoked:${count}`
    });
    return { revokedCount: count };
  }

  private async limit(principal: AdminPrincipal, ctx: RequestContext): Promise<void> {
    const wait = await this.throttle.consume(
      this.policy.mutationsPerAdmin,
      `session-mutation:${principal.adminId}`
    );
    if (wait > 0) {
      await this.audit('suspicious_activity', 'failure', ctx, {
        adminId: principal.adminId,
        sessionId: principal.session.id,
        reason: 'session_mutation_rate'
      });
      throw new AdminAuthError('rate_limited', Math.ceil(wait / 1000));
    }
  }

  private view(row: SessionRecord, currentSessionId: string): AdminSessionView {
    const agent = describeUserAgent(row.userAgent);
    const idle = row.lastSeenAt.getTime() + this.policy.sessionIdleMs;
    return {
      id: row.id,
      current: row.id === currentSessionId,
      status: 'ACTIVE',
      device: agent.device,
      browser: agent.browser,
      operatingSystem: agent.operatingSystem,
      ipAddress: presentableIp(row.ipAddress),
      location: null,
      createdAt: row.createdAt.toISOString(),
      lastActiveAt: row.lastSeenAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      idleExpiresAt: new Date(Math.min(idle, row.expiresAt.getTime())).toISOString(),
      mfaVerifiedAt: row.mfaVerifiedAt.toISOString()
    };
  }
}

/** Derive the logical state of a stored session at a point in time. */
export function sessionStatus(row: SessionRecord, at: Date, idleMs: number): SessionStatus {
  if (row.revokedAt) return 'REVOKED';
  if (row.expiresAt.getTime() <= at.getTime()) return 'EXPIRED';
  if (row.lastSeenAt.getTime() + idleMs <= at.getTime()) return 'EXPIRED';
  return 'ACTIVE';
}
