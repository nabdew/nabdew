import { AdminAuthError } from './errors';
import { dummyPasswordHash, type PasswordHasher } from './password-hasher';
import { permissionsFor, type AdminPermission } from './permissions';
import type { SecretBox } from './secret-box';
import type { AdminAuthStore, AuditSink } from './store';
import { Throttle, type ThrottleRule } from './throttle';
import { fingerprint, hashToken, isWellFormedToken, newToken, normalizeEmail } from './tokens';
import {
  TOTP_DIGITS,
  TOTP_PERIOD_SECONDS,
  base32Encode,
  generateTotpSecret,
  otpauthUri,
  verifyTotp
} from './totp';
import type {
  AdminRecord,
  AdminRole,
  AuditEntry,
  ChallengePurpose,
  ChallengeRecord,
  RequestContext,
  SessionRecord
} from './types';

export interface AdminAuthConfig {
  /** Keys the HMAC fingerprints used in throttle keys and audit rows. */
  fingerprintSecret: string;
  issuer: string;
  challengeTtlMs: number;
  enrollmentChallengeTtlMs: number;
  maxChallengeAttempts: number;
  sessionTtlMs: number;
  sessionIdleMs: number;
  /** Minimum gap between lastSeenAt writes, to keep reads cheap. */
  sessionTouchIntervalMs: number;
  limits: {
    loginPerIp: ThrottleRule;
    loginPerAccount: ThrottleRule;
    mfaPerIp: ThrottleRule;
    mfaPerAdmin: ThrottleRule;
    /** Well-formed but unknown/revoked session tokens from one IP (hijack probing). */
    invalidSessionPerIp: ThrottleRule;
  };
}

const MINUTE = 60_000;

export function defaultAdminAuthConfig(
  overrides: Partial<AdminAuthConfig> & Pick<AdminAuthConfig, 'fingerprintSecret'>
): AdminAuthConfig {
  return {
    issuer: 'Nabdew Admin',
    challengeTtlMs: 5 * MINUTE,
    enrollmentChallengeTtlMs: 10 * MINUTE,
    maxChallengeAttempts: 5,
    sessionTtlMs: 8 * 60 * MINUTE,
    sessionIdleMs: 30 * MINUTE,
    sessionTouchIntervalMs: MINUTE,
    limits: {
      loginPerIp: { limit: 20, windowMs: 15 * MINUTE, blockMs: 15 * MINUTE },
      loginPerAccount: { limit: 5, windowMs: 15 * MINUTE, blockMs: 15 * MINUTE },
      mfaPerIp: { limit: 30, windowMs: 15 * MINUTE, blockMs: 15 * MINUTE },
      mfaPerAdmin: { limit: 5, windowMs: 15 * MINUTE, blockMs: 15 * MINUTE },
      invalidSessionPerIp: { limit: 20, windowMs: 15 * MINUTE, blockMs: 15 * MINUTE }
    },
    ...overrides
  };
}

/** What the API may expose about an administrator. No hashes, secrets or tokens. */
export interface AdminPrincipal {
  adminId: string;
  email: string;
  name: string;
  role: AdminRole;
  permissions: AdminPermission[];
  mfaEnabled: boolean;
  session: {
    id: string;
    createdAt: Date;
    lastActiveAt: Date;
    expiresAt: Date;
    idleExpiresAt: Date;
    mfaVerifiedAt: Date;
  };
}

export interface AuthenticateOptions {
  /**
   * Whether this request counts as activity for the idle timeout. Background
   * polling passes false so it can observe a session without keeping it alive.
   */
  touch?: boolean;
}

export interface LoginResult {
  mfaRequired: true;
  step: 'verify' | 'enroll';
  challengeToken: string;
  expiresAt: Date;
}

export interface EnrollmentDetails {
  otpauthUri: string;
  secret: string;
  issuer: string;
  accountName: string;
  algorithm: 'SHA1';
  digits: number;
  period: number;
  expiresAt: Date;
}

export interface SessionIssued {
  sessionToken: string;
  principal: AdminPrincipal;
}

type Eligibility =
  | 'ok'
  | 'unknown_account'
  | 'suspended'
  | 'disabled'
  | 'enrollment_window_expired'
  | 'mfa_misconfigured';

export interface AdminAuthEngineDeps {
  store: AdminAuthStore;
  audit: AuditSink;
  throttle: Throttle;
  hasher: PasswordHasher;
  secretBox: SecretBox;
  config: AdminAuthConfig;
  now?: () => Date;
  onAuditError?: (error: unknown) => void;
  /** Called when a dependency fails during session validation (then: fail closed). */
  onInfrastructureError?: (error: unknown) => void;
}

/** Associated data binding a sealed MFA secret to exactly one admin. */
export const mfaSecretAad = (adminId: string) => `nabdew:admin-mfa:${adminId}`;

/**
 * Administrator authentication, independent of HTTP and persistence.
 *
 * Invariant: the only code path that creates a session is `issueSession`, and
 * it is reached only after a TOTP code was verified for the challenge's admin
 * and the challenge was atomically consumed.
 */
export class AdminAuthEngine {
  private readonly store: AdminAuthStore;
  private readonly auditSink: AuditSink;
  private readonly throttle: Throttle;
  private readonly hasher: PasswordHasher;
  private readonly box: SecretBox;
  private readonly config: AdminAuthConfig;
  private readonly now: () => Date;
  private readonly onAuditError: (error: unknown) => void;
  private readonly onInfrastructureError: (error: unknown) => void;

  constructor(deps: AdminAuthEngineDeps) {
    this.store = deps.store;
    this.auditSink = deps.audit;
    this.throttle = deps.throttle;
    this.hasher = deps.hasher;
    this.box = deps.secretBox;
    this.config = deps.config;
    this.now = deps.now ?? (() => new Date());
    this.onAuditError = deps.onAuditError ?? (() => undefined);
    this.onInfrastructureError = deps.onInfrastructureError ?? (() => undefined);
    if (!deps.config.fingerprintSecret || deps.config.fingerprintSecret.length < 32) {
      throw new Error('Admin auth fingerprint secret must contain at least 32 characters');
    }
  }

  // ── Step 1–3: primary factor ────────────────────────────────────────────────

  async login(
    input: { email: string; password: string },
    ctx: RequestContext
  ): Promise<LoginResult> {
    const email = normalizeEmail(input.email);
    const subject = this.fp('email', email);
    const ipKey = `login-ip:${this.fp('ip', ctx.ip ?? 'unknown')}`;
    const accountKey = `login-account:${subject}`;

    await this.enforce(this.config.limits.loginPerIp, ipKey, 'login_rate_limited', ctx, {
      subjectFingerprint: subject,
      reason: 'ip_budget'
    });
    const accountWait = await this.throttle.retryAfter(accountKey);
    if (accountWait > 0) {
      await this.audit('login_rate_limited', 'failure', ctx, {
        subjectFingerprint: subject,
        reason: 'account_budget'
      });
      throw new AdminAuthError('rate_limited', Math.ceil(accountWait / 1000));
    }

    const admin = await this.store.findAdminByEmail(email);
    // Always run one Argon2id verification so unknown emails cost the same.
    const storedHash = admin?.passwordHash ?? (await dummyPasswordHash(this.hasher));
    const passwordOk = (await this.hasher.verify(storedHash, input.password)) && admin !== null;
    const eligibility = admin ? this.eligibility(admin) : 'unknown_account';

    if (!passwordOk || eligibility !== 'ok') {
      const blocked = await this.throttle.fail(this.config.limits.loginPerAccount, accountKey);
      await this.audit('login_failed', 'failure', ctx, {
        adminId: admin?.id,
        subjectFingerprint: subject,
        reason: !admin ? 'unknown_account' : !passwordOk ? 'invalid_password' : eligibility
      });
      if (blocked) {
        await this.audit('suspicious_activity', 'failure', ctx, {
          adminId: admin?.id,
          subjectFingerprint: subject,
          reason: 'login_failures_threshold'
        });
      }
      throw new AdminAuthError('invalid_credentials');
    }

    await this.throttle.reset(accountKey);
    if (this.hasher.needsRehash(admin!.passwordHash)) {
      await this.store.updatePasswordHash(admin!.id, await this.hasher.hash(input.password));
    }

    const purpose: ChallengePurpose = admin!.status === 'pending_mfa' ? 'mfa_enroll' : 'mfa_verify';
    const ttl =
      purpose === 'mfa_enroll' ? this.config.enrollmentChallengeTtlMs : this.config.challengeTtlMs;
    const challengeToken = newToken();
    const challenge = await this.store.createChallenge({
      adminId: admin!.id,
      tokenHash: hashToken(challengeToken),
      purpose,
      expiresAt: new Date(this.now().getTime() + ttl),
      ipAddress: ctx.ip,
      userAgent: ctx.userAgent
    });
    await this.audit('login_password_verified', 'success', ctx, {
      adminId: admin!.id,
      reason: purpose
    });

    return {
      mfaRequired: true,
      step: purpose === 'mfa_enroll' ? 'enroll' : 'verify',
      challengeToken,
      expiresAt: challenge.expiresAt
    };
  }

  // ── Step 4–5: second factor → session ───────────────────────────────────────

  async verifyMfa(
    input: { challengeToken: string; code: string },
    ctx: RequestContext,
    previousSessionToken?: string | null
  ): Promise<SessionIssued> {
    const { challenge, admin } = await this.openChallenge(input.challengeToken, 'mfa_verify', ctx);
    if (admin.status !== 'active' || !admin.mfaEnabled || !admin.mfaSecretEnc) {
      return this.abandon(challenge, ctx, admin.id, 'account_ineligible');
    }

    const secret = this.box.open(admin.mfaSecretEnc, mfaSecretAad(admin.id));
    const result = verifyTotp(secret, input.code, this.now().getTime(), admin.mfaLastUsedStep);
    secret.fill(0);
    if (!result.ok) return this.mfaFailure(challenge, admin.id, ctx);

    if (!(await this.store.consumeChallenge(challenge.id, this.now()))) {
      throw new AdminAuthError('invalid_challenge');
    }
    if (!(await this.store.advanceMfaStep(admin.id, result.step!))) {
      await this.audit('mfa_replay_rejected', 'failure', ctx, { adminId: admin.id });
      throw new AdminAuthError('invalid_mfa_code');
    }
    await this.throttle.reset(this.mfaAdminKey(admin.id));
    await this.audit('mfa_verified', 'success', ctx, { adminId: admin.id });
    return this.issueSession(admin, ctx, previousSessionToken);
  }

  // ── Mandatory enrollment for pending administrators ─────────────────────────

  async beginEnrollment(
    input: { challengeToken: string },
    ctx: RequestContext
  ): Promise<EnrollmentDetails> {
    const { challenge, admin } = await this.openChallenge(input.challengeToken, 'mfa_enroll', ctx);
    if (this.eligibility(admin) !== 'ok' || admin.status !== 'pending_mfa') {
      return this.abandon(challenge, ctx, admin.id, 'account_ineligible');
    }
    if (challenge.pendingSecretEnc) {
      // One secret per challenge: a second request means the first response may
      // have been observed elsewhere, so the flow must restart from the password.
      return this.abandon(challenge, ctx, admin.id, 'enrollment_secret_already_issued');
    }

    const secret = generateTotpSecret();
    const sealed = this.box.seal(secret, mfaSecretAad(admin.id));
    if (!(await this.store.setChallengePendingSecret(challenge.id, sealed))) {
      throw new AdminAuthError('invalid_challenge');
    }
    await this.audit('mfa_enrollment_started', 'success', ctx, { adminId: admin.id });

    const details: EnrollmentDetails = {
      otpauthUri: otpauthUri(secret, this.config.issuer, admin.email),
      secret: base32Encode(secret),
      issuer: this.config.issuer,
      accountName: admin.email,
      algorithm: 'SHA1',
      digits: TOTP_DIGITS,
      period: TOTP_PERIOD_SECONDS,
      expiresAt: challenge.expiresAt
    };
    secret.fill(0);
    return details;
  }

  async completeEnrollment(
    input: { challengeToken: string; code: string },
    ctx: RequestContext,
    previousSessionToken?: string | null
  ): Promise<SessionIssued> {
    const { challenge, admin } = await this.openChallenge(input.challengeToken, 'mfa_enroll', ctx);
    if (this.eligibility(admin) !== 'ok' || admin.status !== 'pending_mfa') {
      return this.abandon(challenge, ctx, admin.id, 'account_ineligible');
    }
    if (!challenge.pendingSecretEnc) {
      throw new AdminAuthError('invalid_challenge');
    }

    const sealed = challenge.pendingSecretEnc;
    const secret = this.box.open(sealed, mfaSecretAad(admin.id));
    const result = verifyTotp(secret, input.code, this.now().getTime(), null);
    secret.fill(0);
    if (!result.ok) return this.mfaFailure(challenge, admin.id, ctx);

    if (!(await this.store.consumeChallenge(challenge.id, this.now()))) {
      throw new AdminAuthError('invalid_challenge');
    }
    if (!(await this.store.activateMfa(admin.id, sealed, result.step!, this.now()))) {
      throw new AdminAuthError('invalid_challenge');
    }
    await this.throttle.reset(this.mfaAdminKey(admin.id));
    await this.audit('mfa_enrolled', 'success', ctx, { adminId: admin.id });

    const activated = await this.store.findAdminById(admin.id);
    if (!activated || this.eligibility(activated) !== 'ok' || activated.status !== 'active') {
      throw new AdminAuthError('invalid_challenge');
    }
    return this.issueSession(activated, ctx, previousSessionToken);
  }

  // ── Session lifecycle ───────────────────────────────────────────────────────

  /**
   * Request-time session validation, run on every protected admin request.
   * Order: exists → not revoked → absolute lifetime → idle timeout → account
   * still eligible. The database row is authoritative and nothing is cached,
   * so a revocation made through any API instance applies to the very next
   * request everywhere. Any dependency failure fails closed (503), never open.
   */
  async authenticate(
    sessionToken: string | null | undefined,
    ctx: RequestContext,
    options: AuthenticateOptions = {}
  ): Promise<AdminPrincipal> {
    try {
      return await this.validateSession(sessionToken, ctx, options.touch ?? true);
    } catch (error) {
      if (error instanceof AdminAuthError) throw error;
      this.onInfrastructureError(error);
      throw new AdminAuthError('auth_unavailable');
    }
  }

  private async validateSession(
    sessionToken: string | null | undefined,
    ctx: RequestContext,
    touch: boolean
  ): Promise<AdminPrincipal> {
    if (!isWellFormedToken(sessionToken)) throw new AdminAuthError('unauthenticated');
    const found = await this.store.findSessionByTokenHash(hashToken(sessionToken));
    if (!found) {
      await this.invalidSessionAttempt(ctx, null, null, 'unknown_token');
      throw new AdminAuthError('unauthenticated');
    }

    const { session, admin } = found;
    if (session.revokedAt) {
      await this.invalidSessionAttempt(
        ctx,
        admin.id,
        session.id,
        `revoked:${session.revokedReason ?? 'unknown'}`
      );
      throw new AdminAuthError('unauthenticated');
    }

    const now = this.now();
    const idleDeadline = session.lastSeenAt.getTime() + this.config.sessionIdleMs;
    if (session.expiresAt.getTime() <= now.getTime() || idleDeadline <= now.getTime()) {
      const reason = session.expiresAt.getTime() <= now.getTime() ? 'expired' : 'idle_timeout';
      await this.store.revokeSession(session.id, reason, now);
      await this.audit('session_expired', 'failure', ctx, {
        adminId: admin.id,
        sessionId: session.id,
        reason
      });
      throw new AdminAuthError('session_expired');
    }
    if (admin.status !== 'active' || !admin.mfaEnabled) {
      await this.store.revokeSession(session.id, 'account_ineligible', now);
      await this.audit('session_revoked', 'failure', ctx, {
        adminId: admin.id,
        sessionId: session.id,
        reason: `account_${admin.status}`
      });
      throw new AdminAuthError('unauthenticated');
    }

    let lastSeenAt = session.lastSeenAt;
    if (
      touch &&
      now.getTime() - session.lastSeenAt.getTime() >= this.config.sessionTouchIntervalMs
    ) {
      await this.store.touchSession(session.id, now);
      lastSeenAt = now;
    }
    return this.principal(admin, { ...session, lastSeenAt });
  }

  /** Counts probing with stale or guessed cookies and flags a source that keeps trying. */
  private async invalidSessionAttempt(
    ctx: RequestContext,
    adminId: string | null,
    sessionId: string | null,
    reason: string
  ): Promise<void> {
    const key = `session-invalid-ip:${this.fp('ip', ctx.ip ?? 'unknown')}`;
    const blocked = await this.throttle.fail(this.config.limits.invalidSessionPerIp, key);
    // Known-but-dead sessions are audited one by one; random tokens only in aggregate.
    if (adminId) {
      await this.audit('invalid_session_access', 'failure', ctx, { adminId, sessionId, reason });
    }
    if (blocked) {
      await this.audit('suspicious_activity', 'failure', ctx, {
        adminId,
        sessionId,
        reason: 'invalid_session_threshold'
      });
    }
  }

  async logout(sessionToken: string | null | undefined, ctx: RequestContext): Promise<void> {
    if (!isWellFormedToken(sessionToken)) return;
    const found = await this.store.findSessionByTokenHash(hashToken(sessionToken));
    if (!found || found.session.revokedAt) return;
    await this.store.revokeSession(found.session.id, 'logout', this.now());
    await this.audit('logout', 'success', ctx, {
      adminId: found.admin.id,
      sessionId: found.session.id
    });
  }

  // ── Internals ───────────────────────────────────────────────────────────────

  private async issueSession(
    admin: AdminRecord,
    ctx: RequestContext,
    previousSessionToken?: string | null
  ): Promise<SessionIssued> {
    const now = this.now();
    // Rotation: whatever admin cookie the browser held before authenticating is
    // revoked, so a planted or stale identifier can never become privileged.
    if (isWellFormedToken(previousSessionToken)) {
      const previous = await this.store.findSessionByTokenHash(hashToken(previousSessionToken));
      if (previous && !previous.session.revokedAt) {
        await this.store.revokeSession(previous.session.id, 'rotated', now);
      }
    }

    const sessionToken = newToken();
    const session = await this.store.createSession({
      adminId: admin.id,
      tokenHash: hashToken(sessionToken),
      createdAt: now,
      lastSeenAt: now,
      expiresAt: new Date(now.getTime() + this.config.sessionTtlMs),
      mfaVerifiedAt: now,
      ipAddress: ctx.ip,
      userAgent: ctx.userAgent
    });
    await this.store.recordLogin(admin.id, now);
    await this.audit('session_created', 'success', ctx, {
      adminId: admin.id,
      sessionId: session.id,
      reason: 'password+totp'
    });
    await this.audit('login_succeeded', 'success', ctx, {
      adminId: admin.id,
      sessionId: session.id
    });
    return { sessionToken, principal: this.principal(admin, session) };
  }

  private async openChallenge(
    token: string,
    purpose: ChallengePurpose,
    ctx: RequestContext
  ): Promise<{ challenge: ChallengeRecord; admin: AdminRecord }> {
    const ipKey = `mfa-ip:${this.fp('ip', ctx.ip ?? 'unknown')}`;
    await this.enforce(this.config.limits.mfaPerIp, ipKey, 'mfa_rate_limited', ctx, {
      reason: 'ip_budget'
    });

    if (!isWellFormedToken(token)) throw new AdminAuthError('invalid_challenge');
    const challenge = await this.store.findChallengeByTokenHash(hashToken(token));
    if (!challenge || challenge.purpose !== purpose || challenge.consumedAt) {
      await this.audit('mfa_challenge_invalid', 'failure', ctx, {
        adminId: challenge?.adminId,
        reason: !challenge ? 'not_found' : challenge.consumedAt ? 'already_used' : 'wrong_purpose'
      });
      throw new AdminAuthError('invalid_challenge');
    }
    if (challenge.expiresAt.getTime() <= this.now().getTime()) {
      await this.store.consumeChallenge(challenge.id, this.now());
      await this.audit('mfa_challenge_expired', 'failure', ctx, { adminId: challenge.adminId });
      throw new AdminAuthError('invalid_challenge');
    }
    if (challenge.failedAttempts >= this.config.maxChallengeAttempts) {
      throw new AdminAuthError('invalid_challenge');
    }

    const adminWait = await this.throttle.retryAfter(this.mfaAdminKey(challenge.adminId));
    if (adminWait > 0) {
      await this.audit('mfa_rate_limited', 'failure', ctx, {
        adminId: challenge.adminId,
        reason: 'admin_budget'
      });
      throw new AdminAuthError('rate_limited', Math.ceil(adminWait / 1000));
    }

    const admin = await this.store.findAdminById(challenge.adminId);
    if (!admin) return this.abandon(challenge, ctx, challenge.adminId, 'account_missing');
    return { challenge, admin };
  }

  private async mfaFailure(
    challenge: ChallengeRecord,
    adminId: string,
    ctx: RequestContext
  ): Promise<never> {
    const attempts = await this.store.recordChallengeFailure(challenge.id);
    const blocked = await this.throttle.fail(
      this.config.limits.mfaPerAdmin,
      this.mfaAdminKey(adminId)
    );
    const exhausted = attempts >= this.config.maxChallengeAttempts;
    if (exhausted) await this.store.consumeChallenge(challenge.id, this.now());

    await this.audit('mfa_failed', 'failure', ctx, {
      adminId,
      reason: exhausted ? 'challenge_attempts_exhausted' : 'invalid_code'
    });
    if (blocked || exhausted) {
      await this.audit('suspicious_activity', 'failure', ctx, {
        adminId,
        reason: blocked ? 'mfa_failures_threshold' : 'challenge_attempts_exhausted'
      });
    }
    throw new AdminAuthError(exhausted ? 'invalid_challenge' : 'invalid_mfa_code');
  }

  private async abandon(
    challenge: ChallengeRecord,
    ctx: RequestContext,
    adminId: string,
    reason: string
  ): Promise<never> {
    await this.store.consumeChallenge(challenge.id, this.now());
    await this.audit('mfa_challenge_invalid', 'failure', ctx, { adminId, reason });
    throw new AdminAuthError('invalid_challenge');
  }

  private eligibility(admin: AdminRecord): Eligibility {
    switch (admin.status) {
      case 'active':
        return admin.mfaEnabled && admin.mfaSecretEnc ? 'ok' : 'mfa_misconfigured';
      case 'pending_mfa':
        return admin.mfaEnrollmentExpiresAt &&
          admin.mfaEnrollmentExpiresAt.getTime() > this.now().getTime()
          ? 'ok'
          : 'enrollment_window_expired';
      case 'suspended':
        return 'suspended';
      default:
        return 'disabled';
    }
  }

  private principal(admin: AdminRecord, session: SessionRecord): AdminPrincipal {
    const idle = session.lastSeenAt.getTime() + this.config.sessionIdleMs;
    return {
      adminId: admin.id,
      email: admin.email,
      name: admin.name,
      role: admin.role,
      permissions: permissionsFor(admin.role),
      mfaEnabled: admin.mfaEnabled,
      session: {
        id: session.id,
        createdAt: session.createdAt,
        lastActiveAt: session.lastSeenAt,
        expiresAt: session.expiresAt,
        idleExpiresAt: new Date(Math.min(idle, session.expiresAt.getTime())),
        mfaVerifiedAt: session.mfaVerifiedAt
      }
    };
  }

  private async enforce(
    rule: ThrottleRule,
    key: string,
    event: 'login_rate_limited' | 'mfa_rate_limited',
    ctx: RequestContext,
    detail: Partial<AuditEntry>
  ): Promise<void> {
    const wait = await this.throttle.consume(rule, key);
    if (wait > 0) {
      await this.audit(event, 'failure', ctx, detail);
      throw new AdminAuthError('rate_limited', Math.ceil(wait / 1000));
    }
  }

  private mfaAdminKey(adminId: string): string {
    return `mfa-admin:${this.fp('admin', adminId)}`;
  }

  private fp(purpose: string, value: string): string {
    return fingerprint(this.config.fingerprintSecret, purpose, value);
  }

  private async audit(
    event: AuditEntry['event'],
    outcome: AuditEntry['outcome'],
    ctx: RequestContext,
    detail: Partial<AuditEntry> = {}
  ): Promise<void> {
    try {
      await this.auditSink.record({
        event,
        outcome,
        ipAddress: ctx.ip,
        userAgent: ctx.userAgent,
        ...detail,
        at: this.now()
      });
    } catch (error) {
      // An audit outage must not turn into an authentication bypass or a
      // platform-wide admin lockout; it is surfaced to the operator instead.
      this.onAuditError(error);
    }
  }
}
