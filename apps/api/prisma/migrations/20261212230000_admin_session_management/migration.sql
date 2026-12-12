-- Admin session management (BE-A-AUTH-02).
-- Sessions themselves already live in "admin_sessions" (BE-A-AUTH-01); this adds
-- step-up reauthentication challenges and their single-use grants.

-- CreateTable
CREATE TABLE "admin_reauth_challenges" (
    "id" UUID NOT NULL,
    "adminId" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "tokenHash" CHAR(64) NOT NULL,
    "action" VARCHAR(64) NOT NULL,
    "resourceId" VARCHAR(128),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "failedAttempts" INTEGER NOT NULL DEFAULT 0,
    "verifiedAt" TIMESTAMP(3),
    "grantExpiresAt" TIMESTAMP(3),
    "usedAt" TIMESTAMP(3),
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_reauth_challenges_pkey" PRIMARY KEY ("id"),
    -- A grant exists exactly when the challenge was verified.
    CONSTRAINT "admin_reauth_challenges_grant_check"
        CHECK (("verifiedAt" IS NULL) = ("grantExpiresAt" IS NULL)),
    -- A grant can only be used after verification.
    CONSTRAINT "admin_reauth_challenges_use_check"
        CHECK ("usedAt" IS NULL OR "verifiedAt" IS NOT NULL)
);

-- CreateIndex
CREATE UNIQUE INDEX "admin_reauth_challenges_tokenHash_key" ON "admin_reauth_challenges"("tokenHash");

-- CreateIndex
CREATE INDEX "admin_reauth_challenges_sessionId_action_idx" ON "admin_reauth_challenges"("sessionId", "action");

-- CreateIndex
CREATE INDEX "admin_reauth_challenges_adminId_idx" ON "admin_reauth_challenges"("adminId");

-- CreateIndex
CREATE INDEX "admin_reauth_challenges_expiresAt_idx" ON "admin_reauth_challenges"("expiresAt");

-- AddForeignKey
ALTER TABLE "admin_reauth_challenges" ADD CONSTRAINT "admin_reauth_challenges_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "admin_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_reauth_challenges" ADD CONSTRAINT "admin_reauth_challenges_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "admin_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
