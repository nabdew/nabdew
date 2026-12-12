import { createAuditor, type Auditor } from './auditor';
import { mfaSecretAad, type AdminPrincipal } from './engine';
import { AdminAuthError } from './errors';
import type { PasswordHasher } from './password-hasher';
import type { SecretBox } from './secret-box';
import {
  SENSITIVE_ACTIONS,
  isSensitiveAction,
  type ReauthFactor,
  type ReauthPolicy,
  type SensitiveAction
} from './sensitive-actions';
import type { AdminAuthStore, AuditSink } from './store';
import type { Throttle, ThrottleRule } from './throttle';
import { hashToken, isWellFormedToken, newToken } from './tokens';
import { verifyTotp } from './totp';
import type { RequestContext } from './types';

const RESOURCE_ID = /^[A-Za-z0-9_-]{1,128}$/;

export interface ReauthLimits {
  /** Challenges started per session. */
  startsPerSession: ThrottleRule;
  /** Failed verifications per admin (across sessions). */
  failuresPerAdmin: ThrottleRule;
}

export interface ReauthChallengeIssued {
  challengeToken: string;
  action: SensitiveAction;
  resourceId: string | null;
  factors: ReauthFactor[];
  expiresAt: Date;
}

export interface ReauthGrantIssued {
  action: SensitiveAction;
  resourceId: string | null;
  grantExpiresAt: Date;
}

interface Deps {
  store: AdminAuthStore;
  audit: AuditSink;
  throttle: Throttle;
  hasher: PasswordHasher;
  secretBox: SecretBox;
  policy: ReauthPolicy;
  limits: ReauthLimits;
  now?: () => Date;
  onAuditError?: (error: unknown) => void;
}

/**
 * Step-up authentication for sensitive operations.
 *
 *   start(action, resource)   → challenge bound to admin + session + action + resource
 *   verify(challenge, factors) → single-use grant for that exact action + resource
 *   authorize(action, resource) → consumes the grant; the operation may run once
 *
 * A grant never doubles as a session, never applies to another action or
 * resource, and dies with the session that earned it.
 */
export class AdminReauthService {
  private readonly store: AdminAuthStore;
  private readonly throttle: Throttle;
  private readonly hasher: PasswordHasher;
  private readonly box: SecretBox;
  private readonly policy: ReauthPolicy;
  private readonly limits: ReauthLimits;
  private readonly now: () => Date;
  private readonly audit: Auditor;

  constructor(deps: Deps) {
    this.store = deps.store;
    this.throttle = deps.throttle;
    this.hasher = deps.hasher;
    this.box = deps.secretBox;
    this.policy = deps.policy;
    this.limits = deps.limits;
    this.now = deps.now ?? (() => new Date());
    this.audit = createAuditor(deps.audit, this.now, deps.onAuditError);
    if (!this.policy.factors.includes('totp')) {
      throw new Error('Reauthentication must always require the TOTP factor');
    }
  }

  get factors(): ReauthFactor[] {
    return [...this.policy.factors];
  }

  async start(
    principal: AdminPrincipal,
    input: { action: string; resourceId?: string | null },
    ctx: RequestContext
  ): Promise<ReauthChallengeIssued> {
    const { action, resourceId } = this.scope(input.action, input.resourceId);

    const wait = await this.throttle.consume(
      this.limits.startsPerSession,
      `reauth-start:${principal.session.id}`
    );
    if (wait > 0) throw new AdminAuthError('rate_limited', Math.ceil(wait / 1000));

    const challengeToken = newToken();
    const now = this.now();
    const challenge = await this.store.createReauthChallenge({
      adminId: principal.adminId,
      sessionId: principal.session.id,
      tokenHash: hashToken(challengeToken),
      action,
      resourceId,
      expiresAt: new Date(now.getTime() + this.policy.challengeTtlMs),
      at: now
    });
    await this.audit('reauth_challenge_created', 'success', ctx, {
      adminId: principal.adminId,
      sessionId: principal.session.id,
      reason: scopeLabel(action, resourceId)
    });
    return {
      challengeToken,
      action,
      resourceId,
      factors: this.factors,
      expiresAt: challenge.expiresAt
    };
  }

  async verify(
    principal: AdminPrincipal,
    input: { challengeToken: string; password?: string; code?: string },
    ctx: RequestContext
  ): Promise<ReauthGrantIssued> {
    if (!isWellFormedToken(input.challengeToken))
      throw new AdminAuthError('invalid_reauth_challenge');
    const challenge = await this.store.findReauthChallengeByTokenHash(
      hashToken(input.challengeToken)
    );

    // Bound to the admin AND the session that started it: a challenge is not
    // transferable, even between two sessions of the same administrator.
    if (
      !challenge ||
      challenge.adminId !== principal.adminId ||
      challenge.sessionId !== principal.session.id
    ) {
      await this.audit('reauth_failed', 'failure', ctx, {
        adminId: principal.adminId,
        sessionId: principal.session.id,
        reason: challenge ? 'challenge_not_bound_to_session' : 'challenge_not_found'
      });
      if (challenge) {
        await this.audit('suspicious_activity', 'failure', ctx, {
          adminId: principal.adminId,
          sessionId: principal.session.id,
          reason: 'reauth_challenge_transfer_attempt'
        });
      }
      throw new AdminAuthError('invalid_reauth_challenge');
    }
    if (challenge.verifiedAt || challenge.consumedAt) {
      await this.audit('reauth_failed', 'failure', ctx, {
        adminId: principal.adminId,
        sessionId: principal.session.id,
        reason: 'challenge_already_used'
      });
      throw new AdminAuthError('invalid_reauth_challenge');
    }
    if (challenge.expiresAt.getTime() <= this.now().getTime()) {
      await this.store.consumeReauthChallenge(challenge.id, this.now());
      await this.audit('reauth_failed', 'failure', ctx, {
        adminId: principal.adminId,
        sessionId: principal.session.id,
        reason: 'challenge_expired'
      });
      throw new AdminAuthError('reauth_challenge_expired');
    }

    const failuresKey = `reauth-admin:${principal.adminId}`;
    const wait = await this.throttle.retryAfter(failuresKey);
    if (wait > 0) throw new AdminAuthError('rate_limited', Math.ceil(wait / 1000));

    const admin = await this.store.findAdminById(principal.adminId);
    if (!admin || admin.status !== 'active' || !admin.mfaEnabled || !admin.mfaSecretEnc) {
      await this.store.consumeReauthChallenge(challenge.id, this.now());
      throw new AdminAuthError('unauthenticated');
    }

    // Evaluate every required factor; report one generic failure.
    let passwordOk = true;
    if (this.policy.factors.includes('password')) {
      passwordOk =
        typeof input.password === 'string' &&
        (await this.hasher.verify(admin.passwordHash, input.password));
    }
    const secret = this.box.open(admin.mfaSecretEnc, mfaSecretAad(admin.id));
    const totp =
      typeof input.code === 'string'
        ? verifyTotp(secret, input.code, this.now().getTime(), admin.mfaLastUsedStep)
        : { ok: false as const };
    secret.fill(0);

    if (!passwordOk || !totp.ok) {
      const attempts = await this.store.recordReauthFailure(challenge.id);
      const blocked = await this.throttle.fail(this.limits.failuresPerAdmin, failuresKey);
      const exhausted = attempts >= this.policy.maxAttempts;
      if (exhausted) await this.store.consumeReauthChallenge(challenge.id, this.now());
      await this.audit('reauth_failed', 'failure', ctx, {
        adminId: admin.id,
        sessionId: principal.session.id,
        reason: exhausted ? 'attempts_exhausted' : !passwordOk ? 'factor_rejected' : 'totp_rejected'
      });
      if (blocked || exhausted) {
        await this.audit('suspicious_activity', 'failure', ctx, {
          adminId: admin.id,
          sessionId: principal.session.id,
          reason: blocked ? 'reauth_failures_threshold' : 'reauth_attempts_exhausted'
        });
      }
      throw new AdminAuthError(exhausted ? 'invalid_reauth_challenge' : 'reauth_failed');
    }

    // Replay guard shared with login: this TOTP step can never be used again.
    if (!(await this.store.advanceMfaStep(admin.id, totp.step!))) {
      await this.audit('reauth_failed', 'failure', ctx, {
        adminId: admin.id,
        sessionId: principal.session.id,
        reason: 'totp_replay'
      });
      throw new AdminAuthError('reauth_failed');
    }
    const now = this.now();
    const grantExpiresAt = new Date(now.getTime() + this.policy.grantTtlMs);
    if (!(await this.store.markReauthVerified(challenge.id, now, grantExpiresAt))) {
      throw new AdminAuthError('invalid_reauth_challenge');
    }
    await this.throttle.reset(failuresKey);
    await this.audit('reauth_succeeded', 'success', ctx, {
      adminId: admin.id,
      sessionId: principal.session.id,
      reason: scopeLabel(challenge.action, challenge.resourceId)
    });
    return {
      action: challenge.action as SensitiveAction,
      resourceId: challenge.resourceId,
      grantExpiresAt
    };
  }

  /**
   * Gate for a sensitive operation. Consumes one grant for exactly this
   * admin + session + action + resource, or throws 403 `reauth_required`
   * (with the action/resource the client must reauthenticate for).
   */
  async authorize(
    principal: AdminPrincipal,
    actionName: SensitiveAction,
    rawResourceId: string | null | undefined,
    ctx: RequestContext
  ): Promise<void> {
    const { action, resourceId } = this.scope(actionName, rawResourceId);
    const used = await this.store.useReauthGrant({
      adminId: principal.adminId,
      sessionId: principal.session.id,
      action,
      resourceId,
      at: this.now()
    });
    if (!used) {
      await this.audit('reauth_required', 'failure', ctx, {
        adminId: principal.adminId,
        sessionId: principal.session.id,
        reason: scopeLabel(action, resourceId)
      });
      throw new AdminAuthError('reauth_required', undefined, { action, resourceId });
    }
    await this.audit('sensitive_action_authorized', 'success', ctx, {
      adminId: principal.adminId,
      sessionId: principal.session.id,
      reason: scopeLabel(action, resourceId)
    });
  }

  private scope(
    action: string,
    resourceId: string | null | undefined
  ): { action: SensitiveAction; resourceId: string | null } {
    if (!isSensitiveAction(action)) throw new AdminAuthError('invalid_reauth_challenge');
    const bound = SENSITIVE_ACTIONS[action].resourceBound;
    const resource = resourceId == null || resourceId === '' ? null : String(resourceId);
    if (bound && (!resource || !RESOURCE_ID.test(resource))) {
      throw new AdminAuthError('invalid_reauth_challenge');
    }
    if (!bound && resource !== null) throw new AdminAuthError('invalid_reauth_challenge');
    return { action, resourceId: resource ? resource.toLowerCase() : null };
  }
}

function scopeLabel(action: string, resourceId: string | null): string {
  return resourceId ? `${action}:${resourceId}` : action;
}
