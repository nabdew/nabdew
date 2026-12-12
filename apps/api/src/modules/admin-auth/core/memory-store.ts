import { randomUUID } from 'node:crypto';
import type { AdminAuthStore, AuditSink, ThrottleState, ThrottleStore } from './store';
import type { AdminRecord, AuditEntry, ChallengeRecord, SessionRecord } from './types';

/**
 * In-memory implementation of the persistence ports with the same conditional
 * semantics as the Prisma store. Used by the engine and HTTP integration tests;
 * never wired into the running application.
 */
export class MemoryAdminAuthStore implements AdminAuthStore, AuditSink, ThrottleStore {
  readonly admins = new Map<string, AdminRecord>();
  readonly challenges = new Map<string, ChallengeRecord>();
  readonly sessions = new Map<string, SessionRecord>();
  readonly auditLog: AuditEntry[] = [];
  readonly throttles = new Map<string, ThrottleState & { windowStartedAt: Date }>();

  addAdmin(admin: Partial<AdminRecord> & Pick<AdminRecord, 'email' | 'passwordHash'>): AdminRecord {
    const record: AdminRecord = {
      id: randomUUID(),
      name: 'Platform Admin',
      role: 'admin',
      status: 'pending_mfa',
      mfaEnabled: false,
      mfaSecretEnc: null,
      mfaLastUsedStep: null,
      mfaEnrolledAt: null,
      mfaEnrollmentExpiresAt: null,
      lastLoginAt: null,
      createdAt: new Date(),
      ...admin
    };
    this.admins.set(record.id, record);
    return record;
  }

  // AdminAuthStore
  async findAdminByEmail(email: string) {
    return [...this.admins.values()].find((admin) => admin.email === email) ?? null;
  }
  async findAdminById(id: string) {
    const admin = this.admins.get(id);
    return admin ? { ...admin } : null;
  }
  async updatePasswordHash(adminId: string, passwordHash: string) {
    this.admins.get(adminId)!.passwordHash = passwordHash;
  }
  async recordLogin(adminId: string, at: Date) {
    this.admins.get(adminId)!.lastLoginAt = at;
  }
  async createChallenge(input: Parameters<AdminAuthStore['createChallenge']>[0]) {
    const record: ChallengeRecord = {
      id: randomUUID(),
      adminId: input.adminId,
      tokenHash: input.tokenHash,
      purpose: input.purpose,
      expiresAt: input.expiresAt,
      consumedAt: null,
      failedAttempts: 0,
      pendingSecretEnc: null,
      createdAt: new Date()
    };
    this.challenges.set(record.id, record);
    return { ...record };
  }
  async findChallengeByTokenHash(tokenHash: string) {
    const found = [...this.challenges.values()].find((c) => c.tokenHash === tokenHash);
    return found ? { ...found } : null;
  }
  async recordChallengeFailure(challengeId: string) {
    const challenge = this.challenges.get(challengeId)!;
    challenge.failedAttempts += 1;
    return challenge.failedAttempts;
  }
  async consumeChallenge(challengeId: string, at: Date) {
    const challenge = this.challenges.get(challengeId);
    if (!challenge || challenge.consumedAt) return false;
    challenge.consumedAt = at;
    return challenge.expiresAt.getTime() > at.getTime();
  }
  async setChallengePendingSecret(challengeId: string, sealed: string) {
    const challenge = this.challenges.get(challengeId);
    if (!challenge || challenge.pendingSecretEnc || challenge.consumedAt) return false;
    challenge.pendingSecretEnc = sealed;
    return true;
  }
  async advanceMfaStep(adminId: string, step: number) {
    const admin = this.admins.get(adminId);
    if (!admin || (admin.mfaLastUsedStep !== null && admin.mfaLastUsedStep >= step)) return false;
    admin.mfaLastUsedStep = step;
    return true;
  }
  async activateMfa(adminId: string, sealedSecret: string, step: number, at: Date) {
    const admin = this.admins.get(adminId);
    if (!admin || admin.status !== 'pending_mfa' || admin.mfaEnabled) return false;
    Object.assign(admin, {
      status: 'active',
      mfaEnabled: true,
      mfaSecretEnc: sealedSecret,
      mfaLastUsedStep: step,
      mfaEnrolledAt: at,
      mfaEnrollmentExpiresAt: null
    });
    return true;
  }
  async createSession(input: Parameters<AdminAuthStore['createSession']>[0]) {
    const record: SessionRecord = {
      id: randomUUID(),
      revokedAt: null,
      revokedReason: null,
      ...input
    };
    this.sessions.set(record.id, record);
    return { ...record };
  }
  async findSessionByTokenHash(tokenHash: string) {
    const session = [...this.sessions.values()].find((s) => s.tokenHash === tokenHash);
    if (!session) return null;
    const admin = this.admins.get(session.adminId);
    return admin ? { session: { ...session }, admin: { ...admin } } : null;
  }
  async touchSession(sessionId: string, at: Date) {
    const session = this.sessions.get(sessionId);
    if (session && !session.revokedAt) session.lastSeenAt = at;
  }
  async revokeSession(sessionId: string, reason: string, at: Date) {
    const session = this.sessions.get(sessionId);
    if (!session || session.revokedAt) return false;
    session.revokedAt = at;
    session.revokedReason = reason;
    return true;
  }
  async revokeAllSessions(adminId: string, reason: string, at: Date) {
    let count = 0;
    for (const session of this.sessions.values()) {
      if (session.adminId === adminId && !session.revokedAt) {
        session.revokedAt = at;
        session.revokedReason = reason;
        count += 1;
      }
    }
    return count;
  }

  // AuditSink
  async record(entry: AuditEntry) {
    this.auditLog.push({ ...entry });
  }

  // ThrottleStore
  async increment(key: string, at: Date, windowMs: number) {
    const current = this.throttles.get(key);
    if (!current || current.windowStartedAt.getTime() + windowMs <= at.getTime()) {
      const fresh = { count: 1, windowStartedAt: at, blockedUntil: current?.blockedUntil ?? null };
      this.throttles.set(key, fresh);
      return { count: fresh.count, blockedUntil: fresh.blockedUntil };
    }
    current.count += 1;
    return { count: current.count, blockedUntil: current.blockedUntil };
  }
  async block(key: string, until: Date) {
    const current = this.throttles.get(key);
    if (current) current.blockedUntil = until;
  }
  async get(key: string) {
    const current = this.throttles.get(key);
    return current ? { count: current.count, blockedUntil: current.blockedUntil } : null;
  }
  async reset(key: string) {
    this.throttles.delete(key);
  }
}
