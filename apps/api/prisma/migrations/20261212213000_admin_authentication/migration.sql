-- Admin authentication (BE-A-AUTH-01).
-- Administrator identities, MFA challenges, admin sessions, audit trail and
-- brute-force counters. Separate from merchant identities by design.

-- CreateEnum
CREATE TYPE "AdminRole" AS ENUM ('super_admin', 'admin', 'support');

-- CreateEnum
CREATE TYPE "AdminStatus" AS ENUM ('pending_mfa', 'active', 'suspended', 'disabled');

-- CreateEnum
CREATE TYPE "AdminChallengePurpose" AS ENUM ('mfa_verify', 'mfa_enroll');

-- CreateEnum
CREATE TYPE "AdminAuditOutcome" AS ENUM ('success', 'failure');

-- CreateTable
CREATE TABLE "admin_accounts" (
    "id" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "role" "AdminRole" NOT NULL DEFAULT 'admin',
    "status" "AdminStatus" NOT NULL DEFAULT 'pending_mfa',
    "passwordHash" TEXT NOT NULL,
    "passwordChangedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "mfaEnabled" BOOLEAN NOT NULL DEFAULT false,
    "mfaSecretEnc" TEXT,
    "mfaLastUsedStep" INTEGER,
    "mfaEnrolledAt" TIMESTAMP(3),
    "mfaEnrollmentExpiresAt" TIMESTAMP(3),
    "lastLoginAt" TIMESTAMP(3),
    "createdBy" VARCHAR(120),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admin_accounts_pkey" PRIMARY KEY ("id"),
    -- Emails are stored in canonical form so uniqueness cannot be bypassed by case.
    CONSTRAINT "admin_accounts_email_normalized_check" CHECK ("email" = lower(btrim("email"))),
    -- An administrator can never be active without a configured second factor.
    CONSTRAINT "admin_accounts_active_requires_mfa_check"
        CHECK ("status" <> 'active' OR ("mfaEnabled" AND "mfaSecretEnc" IS NOT NULL))
);

-- CreateTable
CREATE TABLE "admin_auth_challenges" (
    "id" UUID NOT NULL,
    "adminId" UUID NOT NULL,
    "tokenHash" CHAR(64) NOT NULL,
    "purpose" "AdminChallengePurpose" NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "failedAttempts" INTEGER NOT NULL DEFAULT 0,
    "pendingSecretEnc" TEXT,
    "ipAddress" VARCHAR(64),
    "userAgent" VARCHAR(512),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_auth_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_sessions" (
    "id" UUID NOT NULL,
    "adminId" UUID NOT NULL,
    "tokenHash" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "mfaVerifiedAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "revokedReason" VARCHAR(64),
    "ipAddress" VARCHAR(64),
    "userAgent" VARCHAR(512),

    CONSTRAINT "admin_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_audit_events" (
    "id" UUID NOT NULL,
    "event" VARCHAR(64) NOT NULL,
    "outcome" "AdminAuditOutcome" NOT NULL,
    "adminId" UUID,
    "sessionId" UUID,
    "ipAddress" VARCHAR(64),
    "userAgent" VARCHAR(512),
    "subjectFingerprint" VARCHAR(64),
    "reason" VARCHAR(120),
    "actor" VARCHAR(120),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_auth_throttles" (
    "key" VARCHAR(128) NOT NULL,
    "count" INTEGER NOT NULL,
    "windowStartedAt" TIMESTAMP(3) NOT NULL,
    "blockedUntil" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admin_auth_throttles_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "admin_accounts_email_key" ON "admin_accounts"("email");

-- CreateIndex
CREATE INDEX "admin_accounts_status_idx" ON "admin_accounts"("status");

-- CreateIndex
CREATE UNIQUE INDEX "admin_auth_challenges_tokenHash_key" ON "admin_auth_challenges"("tokenHash");

-- CreateIndex
CREATE INDEX "admin_auth_challenges_adminId_idx" ON "admin_auth_challenges"("adminId");

-- CreateIndex
CREATE INDEX "admin_auth_challenges_expiresAt_idx" ON "admin_auth_challenges"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "admin_sessions_tokenHash_key" ON "admin_sessions"("tokenHash");

-- CreateIndex
CREATE INDEX "admin_sessions_adminId_revokedAt_idx" ON "admin_sessions"("adminId", "revokedAt");

-- CreateIndex
CREATE INDEX "admin_sessions_expiresAt_idx" ON "admin_sessions"("expiresAt");

-- CreateIndex
CREATE INDEX "admin_audit_events_adminId_createdAt_idx" ON "admin_audit_events"("adminId", "createdAt");

-- CreateIndex
CREATE INDEX "admin_audit_events_event_createdAt_idx" ON "admin_audit_events"("event", "createdAt");

-- CreateIndex
CREATE INDEX "admin_audit_events_createdAt_idx" ON "admin_audit_events"("createdAt");

-- CreateIndex
CREATE INDEX "admin_auth_throttles_updatedAt_idx" ON "admin_auth_throttles"("updatedAt");

-- AddForeignKey
ALTER TABLE "admin_auth_challenges" ADD CONSTRAINT "admin_auth_challenges_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "admin_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_sessions" ADD CONSTRAINT "admin_sessions_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "admin_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
