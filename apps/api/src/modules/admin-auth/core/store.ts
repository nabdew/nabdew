import type {
  AdminRecord,
  AuditEntry,
  ChallengePurpose,
  ChallengeRecord,
  SessionRecord
} from './types';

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
