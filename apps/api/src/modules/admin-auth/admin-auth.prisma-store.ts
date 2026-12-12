import type {
  AdminAccount,
  AdminAuthChallenge,
  AdminReauthChallenge,
  AdminSession
} from '../../generated/prisma/client';
import { prisma } from '../../../shared/database';
import { newId } from '../../../shared/ids';
import logger from '../../../shared/logger';
import type {
  AdminAuthStore,
  AuditSink,
  OwnedRevocation,
  ThrottleState,
  ThrottleStore
} from './core/store';
import type {
  AdminRecord,
  AuditEntry,
  ChallengeRecord,
  ReauthChallengeRecord,
  SessionRecord
} from './core/types';

function toAdmin(row: AdminAccount): AdminRecord {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    status: row.status,
    passwordHash: row.passwordHash,
    mfaEnabled: row.mfaEnabled,
    mfaSecretEnc: row.mfaSecretEnc,
    mfaLastUsedStep: row.mfaLastUsedStep,
    mfaEnrolledAt: row.mfaEnrolledAt,
    mfaEnrollmentExpiresAt: row.mfaEnrollmentExpiresAt,
    lastLoginAt: row.lastLoginAt,
    createdAt: row.createdAt
  };
}

function toChallenge(row: AdminAuthChallenge): ChallengeRecord {
  return {
    id: row.id,
    adminId: row.adminId,
    tokenHash: row.tokenHash,
    purpose: row.purpose,
    expiresAt: row.expiresAt,
    consumedAt: row.consumedAt,
    failedAttempts: row.failedAttempts,
    pendingSecretEnc: row.pendingSecretEnc,
    createdAt: row.createdAt
  };
}

function toSession(row: AdminSession): SessionRecord {
  return {
    id: row.id,
    adminId: row.adminId,
    tokenHash: row.tokenHash,
    createdAt: row.createdAt,
    lastSeenAt: row.lastSeenAt,
    expiresAt: row.expiresAt,
    mfaVerifiedAt: row.mfaVerifiedAt,
    revokedAt: row.revokedAt,
    revokedReason: row.revokedReason,
    ipAddress: row.ipAddress,
    userAgent: row.userAgent
  };
}

function toReauth(row: AdminReauthChallenge): ReauthChallengeRecord {
  return {
    id: row.id,
    adminId: row.adminId,
    sessionId: row.sessionId,
    tokenHash: row.tokenHash,
    action: row.action,
    resourceId: row.resourceId,
    expiresAt: row.expiresAt,
    failedAttempts: row.failedAttempts,
    verifiedAt: row.verifiedAt,
    grantExpiresAt: row.grantExpiresAt,
    usedAt: row.usedAt,
    consumedAt: row.consumedAt,
    createdAt: row.createdAt
  };
}

const clip = (value: string | null | undefined, max: number) =>
  value == null ? null : value.slice(0, max);

/**
 * PostgreSQL persistence for admin authentication. State transitions are
 * conditional `updateMany` calls so the database, not application timing,
 * decides which of two concurrent requests wins.
 */
export class PrismaAdminAuthStore implements AdminAuthStore {
  async findAdminByEmail(email: string) {
    const row = await prisma.adminAccount.findUnique({ where: { email } });
    return row ? toAdmin(row) : null;
  }

  async findAdminById(id: string) {
    const row = await prisma.adminAccount.findUnique({ where: { id } });
    return row ? toAdmin(row) : null;
  }

  async updatePasswordHash(adminId: string, passwordHash: string) {
    await prisma.adminAccount.update({ where: { id: adminId }, data: { passwordHash } });
  }

  async recordLogin(adminId: string, at: Date) {
    await prisma.adminAccount.update({ where: { id: adminId }, data: { lastLoginAt: at } });
  }

  async createChallenge(input: Parameters<AdminAuthStore['createChallenge']>[0]) {
    const row = await prisma.adminAuthChallenge.create({
      data: {
        id: newId(),
        adminId: input.adminId,
        tokenHash: input.tokenHash,
        purpose: input.purpose,
        expiresAt: input.expiresAt,
        ipAddress: clip(input.ipAddress, 64),
        userAgent: clip(input.userAgent, 512)
      }
    });
    return toChallenge(row);
  }

  async findChallengeByTokenHash(tokenHash: string) {
    const row = await prisma.adminAuthChallenge.findUnique({ where: { tokenHash } });
    return row ? toChallenge(row) : null;
  }

  async recordChallengeFailure(challengeId: string) {
    const row = await prisma.adminAuthChallenge.update({
      where: { id: challengeId },
      data: { failedAttempts: { increment: 1 } },
      select: { failedAttempts: true }
    });
    return row.failedAttempts;
  }

  async consumeChallenge(challengeId: string, at: Date) {
    const { count } = await prisma.adminAuthChallenge.updateMany({
      where: { id: challengeId, consumedAt: null },
      data: { consumedAt: at }
    });
    if (count !== 1) return false;
    const row = await prisma.adminAuthChallenge.findUnique({
      where: { id: challengeId },
      select: { expiresAt: true }
    });
    return Boolean(row && row.expiresAt.getTime() > at.getTime());
  }

  async setChallengePendingSecret(challengeId: string, sealed: string) {
    const { count } = await prisma.adminAuthChallenge.updateMany({
      where: { id: challengeId, pendingSecretEnc: null, consumedAt: null },
      data: { pendingSecretEnc: sealed }
    });
    return count === 1;
  }

  async advanceMfaStep(adminId: string, step: number) {
    const { count } = await prisma.adminAccount.updateMany({
      where: {
        id: adminId,
        OR: [{ mfaLastUsedStep: null }, { mfaLastUsedStep: { lt: step } }]
      },
      data: { mfaLastUsedStep: step }
    });
    return count === 1;
  }

  async activateMfa(adminId: string, sealedSecret: string, step: number, at: Date) {
    const { count } = await prisma.adminAccount.updateMany({
      where: { id: adminId, status: 'pending_mfa', mfaEnabled: false },
      data: {
        status: 'active',
        mfaEnabled: true,
        mfaSecretEnc: sealedSecret,
        mfaLastUsedStep: step,
        mfaEnrolledAt: at,
        mfaEnrollmentExpiresAt: null
      }
    });
    return count === 1;
  }

  async createSession(input: Parameters<AdminAuthStore['createSession']>[0]) {
    const row = await prisma.adminSession.create({
      data: {
        id: newId(),
        ...input,
        ipAddress: clip(input.ipAddress, 64),
        userAgent: clip(input.userAgent, 512)
      }
    });
    return toSession(row);
  }

  async findSessionByTokenHash(tokenHash: string) {
    const row = await prisma.adminSession.findUnique({
      where: { tokenHash },
      include: { admin: true }
    });
    return row ? { session: toSession(row), admin: toAdmin(row.admin) } : null;
  }

  async touchSession(sessionId: string, at: Date) {
    await prisma.adminSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { lastSeenAt: at }
    });
  }

  async revokeSession(sessionId: string, reason: string, at: Date) {
    const { count } = await prisma.adminSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: at, revokedReason: reason.slice(0, 64) }
    });
    return count === 1;
  }

  async revokeAllSessions(adminId: string, reason: string, at: Date) {
    const { count } = await prisma.adminSession.updateMany({
      where: { adminId, revokedAt: null },
      data: { revokedAt: at, revokedReason: reason.slice(0, 64) }
    });
    return count;
  }

  // ── Session management (BE-A-AUTH-02) ──

  async listActiveSessions(adminId: string, at: Date, idleSince: Date) {
    const rows = await prisma.adminSession.findMany({
      where: {
        adminId,
        revokedAt: null,
        expiresAt: { gt: at },
        lastSeenAt: { gt: idleSince }
      },
      orderBy: { lastSeenAt: 'desc' }
    });
    return rows.map(toSession);
  }

  async revokeOwnedSession(
    adminId: string,
    sessionId: string,
    reason: string,
    at: Date
  ): Promise<OwnedRevocation> {
    // Ownership is part of the WHERE clause: a foreign id matches nothing.
    const { count } = await prisma.adminSession.updateMany({
      where: { id: sessionId, adminId, revokedAt: null, expiresAt: { gt: at } },
      data: { revokedAt: at, revokedReason: reason.slice(0, 64) }
    });
    if (count === 1) return 'revoked';
    const row = await prisma.adminSession.findUnique({
      where: { id: sessionId },
      select: { adminId: true }
    });
    if (!row) return 'not_found';
    return row.adminId === adminId ? 'already_inactive' : 'foreign';
  }

  async revokeOtherSessions(
    adminId: string,
    keepSessionId: string,
    reason: string,
    at: Date,
    idleSince: Date
  ) {
    return prisma.$transaction(async (tx) => {
      // Lock every live session of this admin in a fixed order. Two concurrent
      // "revoke others" calls serialize here instead of deadlocking, and the
      // second one re-reads rows the first one revoked.
      const live = await tx.$queryRaw<Array<{ id: string; expiresAt: Date; lastSeenAt: Date }>>`
        SELECT "id", "expiresAt", "lastSeenAt"
        FROM "admin_sessions"
        WHERE "adminId" = ${adminId}::uuid AND "revokedAt" IS NULL
        ORDER BY "id"
        FOR UPDATE`;
      const keep = live.find((row) => row.id === keepSessionId);
      if (
        !keep ||
        new Date(keep.expiresAt).getTime() <= at.getTime() ||
        new Date(keep.lastSeenAt).getTime() <= idleSince.getTime()
      ) {
        return null;
      }
      const { count } = await tx.adminSession.updateMany({
        where: { adminId, id: { not: keepSessionId }, revokedAt: null },
        data: { revokedAt: at, revokedReason: reason.slice(0, 64) }
      });
      return count;
    });
  }

  async createReauthChallenge(input: Parameters<AdminAuthStore['createReauthChallenge']>[0]) {
    const [, row] = await prisma.$transaction([
      // At most one pending challenge per session + action + resource.
      prisma.adminReauthChallenge.updateMany({
        where: {
          sessionId: input.sessionId,
          action: input.action,
          resourceId: input.resourceId,
          verifiedAt: null,
          consumedAt: null
        },
        data: { consumedAt: input.at }
      }),
      prisma.adminReauthChallenge.create({
        data: {
          id: newId(),
          adminId: input.adminId,
          sessionId: input.sessionId,
          tokenHash: input.tokenHash,
          action: input.action,
          resourceId: input.resourceId,
          expiresAt: input.expiresAt,
          createdAt: input.at
        }
      })
    ]);
    return toReauth(row);
  }

  async findReauthChallengeByTokenHash(tokenHash: string) {
    const row = await prisma.adminReauthChallenge.findUnique({ where: { tokenHash } });
    return row ? toReauth(row) : null;
  }

  async recordReauthFailure(challengeId: string) {
    const row = await prisma.adminReauthChallenge.update({
      where: { id: challengeId },
      data: { failedAttempts: { increment: 1 } },
      select: { failedAttempts: true }
    });
    return row.failedAttempts;
  }

  async consumeReauthChallenge(challengeId: string, at: Date) {
    await prisma.adminReauthChallenge.updateMany({
      where: { id: challengeId, consumedAt: null },
      data: { consumedAt: at }
    });
  }

  async markReauthVerified(challengeId: string, at: Date, grantExpiresAt: Date) {
    const { count } = await prisma.adminReauthChallenge.updateMany({
      where: { id: challengeId, verifiedAt: null, consumedAt: null, expiresAt: { gt: at } },
      data: { verifiedAt: at, grantExpiresAt }
    });
    return count === 1;
  }

  async useReauthGrant(input: Parameters<AdminAuthStore['useReauthGrant']>[0]) {
    const scope = {
      adminId: input.adminId,
      sessionId: input.sessionId,
      action: input.action,
      resourceId: input.resourceId,
      verifiedAt: { not: null },
      usedAt: null,
      consumedAt: null,
      grantExpiresAt: { gt: input.at }
    };
    const grant = await prisma.adminReauthChallenge.findFirst({
      where: scope,
      orderBy: { verifiedAt: 'asc' },
      select: { id: true }
    });
    if (!grant) return false;
    // Conditional claim: of two concurrent requests, exactly one gets the grant.
    const { count } = await prisma.adminReauthChallenge.updateMany({
      where: { ...scope, id: grant.id },
      data: { usedAt: input.at }
    });
    return count === 1;
  }
}

/** Writes the audit table and mirrors a one-line structured log for SIEM shipping. */
export class PrismaAdminAuditSink implements AuditSink {
  async record(entry: AuditEntry) {
    await prisma.adminAuditEvent.create({
      data: {
        id: newId(),
        event: entry.event,
        outcome: entry.outcome,
        adminId: entry.adminId ?? null,
        sessionId: entry.sessionId ?? null,
        ipAddress: clip(entry.ipAddress, 64),
        userAgent: clip(entry.userAgent, 512),
        subjectFingerprint: clip(entry.subjectFingerprint, 64),
        reason: clip(entry.reason, 120),
        actor: clip(entry.actor, 120),
        createdAt: entry.at
      }
    });
    const line = {
      event: entry.event,
      outcome: entry.outcome,
      adminId: entry.adminId ?? undefined,
      sessionId: entry.sessionId ?? undefined,
      ip: entry.ipAddress ?? undefined,
      reason: entry.reason ?? undefined
    };
    if (entry.event === 'suspicious_activity') logger.warn('admin_auth', line);
    else logger.info('admin_auth', line);
  }
}

/** Fixed-window counters with one atomic upsert per event. */
export class PrismaThrottleStore implements ThrottleStore {
  async increment(key: string, at: Date, windowMs: number): Promise<ThrottleState> {
    const windowStart = new Date(at.getTime() - windowMs);
    const rows = await prisma.$queryRaw<Array<{ count: number; blockedUntil: Date | null }>>`
      INSERT INTO "admin_auth_throttles" ("key", "count", "windowStartedAt", "blockedUntil", "updatedAt")
      VALUES (${key}, 1, ${at}, NULL, ${at})
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE
          WHEN "admin_auth_throttles"."windowStartedAt" <= ${windowStart} THEN 1
          ELSE "admin_auth_throttles"."count" + 1
        END,
        "windowStartedAt" = CASE
          WHEN "admin_auth_throttles"."windowStartedAt" <= ${windowStart} THEN ${at}
          ELSE "admin_auth_throttles"."windowStartedAt"
        END,
        "updatedAt" = ${at}
      RETURNING "count", "blockedUntil"`;
    const row = rows[0];
    return { count: Number(row.count), blockedUntil: row.blockedUntil };
  }

  async block(key: string, until: Date) {
    await prisma.adminAuthThrottle.updateMany({ where: { key }, data: { blockedUntil: until } });
  }

  async get(key: string) {
    const row = await prisma.adminAuthThrottle.findUnique({ where: { key } });
    return row ? { count: row.count, blockedUntil: row.blockedUntil } : null;
  }

  async reset(key: string) {
    await prisma.adminAuthThrottle.deleteMany({ where: { key } });
  }
}

/** Housekeeping for the operator CLI: drop rows that can no longer matter. */
export async function purgeExpiredAdminAuthState(now = new Date()) {
  const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const [challenges, reauthChallenges, throttles, sessions] = await Promise.all([
    prisma.adminAuthChallenge.deleteMany({ where: { expiresAt: { lt: dayAgo } } }),
    // A reauth row is dead once both its answer window and any grant have lapsed.
    prisma.adminReauthChallenge.deleteMany({
      where: {
        expiresAt: { lt: dayAgo },
        OR: [{ grantExpiresAt: null }, { grantExpiresAt: { lt: dayAgo } }]
      }
    }),
    prisma.adminAuthThrottle.deleteMany({
      where: {
        updatedAt: { lt: dayAgo },
        OR: [{ blockedUntil: null }, { blockedUntil: { lt: now } }]
      }
    }),
    // Only sessions that can no longer authenticate: past their absolute expiry,
    // or revoked, for longer than the retention window. Audit rows are kept.
    prisma.adminSession.deleteMany({
      where: { OR: [{ expiresAt: { lt: monthAgo } }, { revokedAt: { lt: monthAgo } }] }
    })
  ]);
  return {
    challenges: challenges.count,
    reauthChallenges: reauthChallenges.count,
    throttles: throttles.count,
    sessions: sessions.count
  };
}
