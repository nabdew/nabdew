import type {
  AdminRecord,
  AuditEntry,
  ChallengePurpose,
  ChallengeRecord,
  ReauthChallengeRecord,
  SessionRecord
} from './types';

export type OwnedRevocation = 'revoked' | 'already_inactive' | 'not_found' | 'foreign';

/**
 * Persistence port for admin authentication. Every method that changes
 * authentication state is a single conditional write, so concurrent requests
 * cannot both consume one challenge or both use one TOTP step.
 */
export interface AdminAuthStore {
  findAdminByEmail(email: string): Promise<AdminRecord | null>;
  findAdminById(id: string): Promise<AdminRecord | null>;
  updatePasswordHash(adminId: string, passwordHash: string): Promise<void>;
  recordLogin(adminId: string, at: Date): Promise<void>;

  createChallenge(input: {
    adminId: string;
    tokenHash: string;
    purpose: ChallengePurpose;
    expiresAt: Date;
    ipAddress: string | null;
    userAgent: string | null;
  }): Promise<ChallengeRecord>;
  findChallengeByTokenHash(tokenHash: string): Promise<ChallengeRecord | null>;
  /** Atomically increments and returns the new failed-attempt count. */
  recordChallengeFailure(challengeId: string): Promise<number>;
  /** Marks the challenge used. False when it was already consumed or has expired. */
  consumeChallenge(challengeId: string, at: Date): Promise<boolean>;
  /** Stores the enrollment secret once. False if one was already issued. */
  setChallengePendingSecret(challengeId: string, sealed: string): Promise<boolean>;

  /** Advance the replay guard. False when `step` is not newer than the last accepted step. */
  advanceMfaStep(adminId: string, step: number): Promise<boolean>;
  /** Pending → active with MFA on. False unless the admin is still pending enrollment. */
  activateMfa(adminId: string, sealedSecret: string, step: number, at: Date): Promise<boolean>;

  createSession(
    input: Omit<SessionRecord, 'id' | 'revokedAt' | 'revokedReason'>
  ): Promise<SessionRecord>;
  findSessionByTokenHash(
    tokenHash: string
  ): Promise<{ session: SessionRecord; admin: AdminRecord } | null>;
  touchSession(sessionId: string, at: Date): Promise<void>;
  revokeSession(sessionId: string, reason: string, at: Date): Promise<boolean>;
  revokeAllSessions(adminId: string, reason: string, at: Date): Promise<number>;

  // ── Session management (BE-A-AUTH-02) ──
  /** Sessions of one admin that are unrevoked, within absolute lifetime and not idle. */
  listActiveSessions(adminId: string, at: Date, idleSince: Date): Promise<SessionRecord[]>;
  /**
   * Revoke `sessionId` only if it belongs to `adminId`. The ownership test is
   * part of the write itself, so a foreign id can never be revoked.
   * 'foreign' is for the audit trail only and must not reach the client.
   */
  revokeOwnedSession(
    adminId: string,
    sessionId: string,
    reason: string,
    at: Date
  ): Promise<OwnedRevocation>;
  /**
   * In one transaction: confirm `keepSessionId` is still an active session of
   * `adminId`, then revoke every other unrevoked session of that admin.
   * Returns null (and changes nothing) when the kept session is no longer active.
   */
  revokeOtherSessions(
    adminId: string,
    keepSessionId: string,
    reason: string,
    at: Date,
    idleSince: Date
  ): Promise<number | null>;

  // ── Reauthentication ──
  /** Creates a challenge and invalidates pending ones for the same session/action/resource. */
  createReauthChallenge(input: {
    adminId: string;
    sessionId: string;
    tokenHash: string;
    action: string;
    resourceId: string | null;
    expiresAt: Date;
    at: Date;
  }): Promise<ReauthChallengeRecord>;
  findReauthChallengeByTokenHash(tokenHash: string): Promise<ReauthChallengeRecord | null>;
  recordReauthFailure(challengeId: string): Promise<number>;
  /** Invalidate without granting. */
  consumeReauthChallenge(challengeId: string, at: Date): Promise<void>;
  /** pending → verified. False if already verified/consumed or expired. */
  markReauthVerified(challengeId: string, at: Date, grantExpiresAt: Date): Promise<boolean>;
  /** Use one unexpired grant for exactly this admin/session/action/resource. */
  useReauthGrant(input: {
    adminId: string;
    sessionId: string;
    action: string;
    resourceId: string | null;
    at: Date;
  }): Promise<boolean>;
}

export interface AuditSink {
  record(entry: AuditEntry): Promise<void>;
}

export interface ThrottleState {
  count: number;
  blockedUntil: Date | null;
}

/** Fixed-window counters with a temporary block, keyed by opaque fingerprints. */
export interface ThrottleStore {
  /** Atomically count one event, starting a new window when the old one lapsed. */
  increment(key: string, at: Date, windowMs: number): Promise<ThrottleState>;
  block(key: string, until: Date): Promise<void>;
  get(key: string): Promise<ThrottleState | null>;
  reset(key: string): Promise<void>;
}
