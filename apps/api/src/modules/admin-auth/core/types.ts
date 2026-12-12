/**
 * Administrator identity model. Deliberately separate from the merchant `User`
 * and Better Auth tables: nothing a merchant session carries can resolve to an
 * administrator, and no merchant code path writes these records.
 */
export const ADMIN_ROLES = ['super_admin', 'admin', 'support'] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export const ADMIN_STATUSES = ['pending_mfa', 'active', 'suspended', 'disabled'] as const;
export type AdminStatus = (typeof ADMIN_STATUSES)[number];

export type ChallengePurpose = 'mfa_verify' | 'mfa_enroll';

export interface AdminRecord {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  status: AdminStatus;
  passwordHash: string;
  mfaEnabled: boolean;
  mfaSecretEnc: string | null;
  mfaLastUsedStep: number | null;
  mfaEnrolledAt: Date | null;
  /** Provisioning/reset sets this; enrollment is refused after it passes. */
  mfaEnrollmentExpiresAt: Date | null;
  lastLoginAt: Date | null;
  createdAt: Date;
}

export interface ChallengeRecord {
  id: string;
  adminId: string;
  tokenHash: string;
  purpose: ChallengePurpose;
  expiresAt: Date;
  consumedAt: Date | null;
  failedAttempts: number;
  /** Enrollment only: the not-yet-confirmed TOTP secret, sealed. */
  pendingSecretEnc: string | null;
  createdAt: Date;
}

export interface SessionRecord {
  id: string;
  adminId: string;
  tokenHash: string;
  createdAt: Date;
  lastSeenAt: Date;
  expiresAt: Date;
  mfaVerifiedAt: Date;
  revokedAt: Date | null;
  revokedReason: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}

export interface RequestContext {
  ip: string | null;
  userAgent: string | null;
}

export type AuditEvent =
  | 'login_password_verified'
  | 'login_failed'
  | 'login_succeeded'
  | 'login_rate_limited'
  | 'mfa_verified'
  | 'mfa_failed'
  | 'mfa_rate_limited'
  | 'mfa_challenge_expired'
  | 'mfa_challenge_invalid'
  | 'mfa_replay_rejected'
  | 'mfa_enrollment_started'
  | 'mfa_enrolled'
  | 'session_created'
  | 'session_expired'
  | 'session_revoked'
  | 'session_revoke_denied'
  | 'sessions_revoked_bulk'
  | 'invalid_session_access'
  | 'logout'
  | 'reauth_required'
  | 'reauth_challenge_created'
  | 'reauth_succeeded'
  | 'reauth_failed'
  | 'sensitive_action_authorized'
  | 'suspicious_activity'
  | 'admin_provisioned'
  | 'admin_status_changed'
  | 'admin_mfa_reset'
  | 'admin_password_reset';

export interface AuditEntry {
  event: AuditEvent;
  outcome: 'success' | 'failure';
  adminId?: string | null;
  sessionId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  /** Keyed hash of an unverified identifier (e.g. attempted email); never the raw value. */
  subjectFingerprint?: string | null;
  reason?: string | null;
  actor?: string | null;
  at: Date;
}

/** Logical session states. Only ACTIVE sessions authenticate; the rest are derived, not stored. */
export type SessionStatus = 'ACTIVE' | 'EXPIRED' | 'REVOKED';

/**
 * Proof-of-presence for one sensitive action. Lifecycle:
 * pending → verified (a short-lived grant) → used; or pending → consumed
 * (expired, exhausted, or superseded) without ever granting anything.
 */
export interface ReauthChallengeRecord {
  id: string;
  adminId: string;
  sessionId: string;
  tokenHash: string;
  action: string;
  resourceId: string | null;
  expiresAt: Date;
  failedAttempts: number;
  verifiedAt: Date | null;
  grantExpiresAt: Date | null;
  usedAt: Date | null;
  consumedAt: Date | null;
  createdAt: Date;
}
