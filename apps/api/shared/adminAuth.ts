import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { hashPassword, verifyPassword } from 'better-auth/crypto';
import { prisma } from './database';
import { newId } from './ids';
import logger from './logger';
import { sendMail } from './mail';
import {
  ADMIN_LOGIN_MAX_FAILURES,
  ADMIN_LOGIN_MAX_IP_FAILURES,
  ADMIN_LOGIN_WINDOW_MS,
  ADMIN_MAX_MFA_ATTEMPTS,
  ADMIN_MAX_MFA_RESENDS,
  ADMIN_MFA_COOKIE,
  ADMIN_MFA_DIGITS,
  ADMIN_MFA_METHOD,
  ADMIN_MFA_RESEND_COOLDOWN_MS,
  ADMIN_MFA_TTL_MS,
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_MS,
  adminCookieOptions,
  adminTransportIsSecure,
  classifyAdminLogin,
  classifyAdminSession,
  classifyMfaAttempt,
  classifyMfaResend,
  maskEmail,
  messageForAdminAuth,
  normalizeAdminEmail,
  validateAdminCredentials,
  validateMfaCode,
  type AdminAuthCode,
  type AdminCookieOptions,
  type AdminFieldErrors
} from './adminAuthPolicy';

/**
 * Privileged admin authentication.
 *
 * Password checks use the existing credential hash. They do not call the
 * merchant sign-in endpoint and they do not create a Better Auth session.
 * A session cookie is issued only after the email verification code matches.
 * The code and the session token are stored as hashes and are never logged.
 */

export interface AdminSetCookie {
  name: string;
  value: string;
  options: AdminCookieOptions;
}

export interface AdminMfaView {
  method: typeof ADMIN_MFA_METHOD;
  expiresAt: string;
  destination: string;
  canResend: boolean;
  expired: boolean;
}

export interface AdminPrincipal {
  userId: string;
  email: string;
  name: string;
  role: 'admin';
  isAdmin: true;
  isActive: true;
  isVerified: true;
  createdAt: Date;
}

type CookieClear = string[];

export type AdminAuthResult =
  | {
      ok: true;
      status: 'mfa_required' | 'resent';
      mfa: AdminMfaView;
      cookies: AdminSetCookie[];
      clear: CookieClear;
    }
  | {
      ok: true;
      status: 'authenticated' | 'signed_out';
      cookies: AdminSetCookie[];
      clear: CookieClear;
    }
  | {
      ok: false;
      code: AdminAuthCode;
      message: string;
      fieldErrors?: AdminFieldErrors;
      cookies: AdminSetCookie[];
      clear: CookieClear;
    };

export type AdminSessionResult =
  | { status: 'missing' }
  | { status: 'expired' }
  | { status: 'unauthorized' }
  | { status: 'ok'; identity: AdminPrincipal };

interface ChallengeUser {
  id: string;
  email: string;
}

function failure(
  code: AdminAuthCode,
  extra: { fieldErrors?: AdminFieldErrors; clear?: CookieClear } = {}
): AdminAuthResult {
  return {
    ok: false,
    code,
    message: messageForAdminAuth(code),
    fieldErrors: extra.fieldErrors,
    cookies: [],
    clear: extra.clear ?? []
  };
}

function secureCookies(): boolean {
  const base = process.env.BETTER_AUTH_URL || process.env.APP_URL || 'http://localhost:3000';
  return adminTransportIsSecure(base);
}

function mfaCookie(challengeId: string): AdminSetCookie {
  return {
    name: ADMIN_MFA_COOKIE,
    value: challengeId,
    options: adminCookieOptions(secureCookies(), Math.floor(ADMIN_MFA_TTL_MS / 1000))
  };
}

function sessionCookie(token: string): AdminSetCookie {
  return {
    name: ADMIN_SESSION_COOKIE,
    value: token,
    options: adminCookieOptions(secureCookies(), Math.floor(ADMIN_SESSION_TTL_MS / 1000))
  };
}

function authSecret(): string {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('BETTER_AUTH_SECRET must contain at least 32 characters');
  }
  return secret;
}

function hashMfaCode(code: string): string {
  return createHmac('sha256', authSecret()).update(code).digest('hex');
}

function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function sameHex(left: string, right: string): boolean {
  const a = Buffer.from(left, 'hex');
  const b = Buffer.from(right, 'hex');
  if (a.length === 0 || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function throttleKey(scope: string, value: string): string {
  return createHash('sha256').update(`${scope}:${value}`).digest('hex');
}

let dummyHash: Promise<string> | undefined;

function dummyPasswordHash(): Promise<string> {
  dummyHash ??= hashPassword('nabdew-admin-auth-timing-pad').catch((error: unknown) => {
    dummyHash = undefined;
    throw error;
  });
  return dummyHash;
}

async function passwordMatches(hash: string | null | undefined, password: string): Promise<boolean> {
  if (!hash) {
    await verifyPassword({ hash: await dummyPasswordHash(), password });
    return false;
  }
  return verifyPassword({ hash, password });
}

async function isThrottled(key: string, windowMs: number, max: number): Promise<boolean> {
  const row = await prisma.adminAuthThrottle.findUnique({ where: { key } });
  if (!row) return false;
  if (Date.now() - row.windowStart.getTime() >= windowMs) return false;
  return row.count >= max;
}

async function bumpThrottle(key: string, windowMs: number): Promise<void> {
  const now = new Date();
  const row = await prisma.adminAuthThrottle.findUnique({ where: { key } });
  if (!row || now.getTime() - row.windowStart.getTime() >= windowMs) {
    await prisma.adminAuthThrottle.upsert({
      where: { key },
      create: { id: newId(), key, count: 1, windowStart: now },
      update: { count: 1, windowStart: now }
    });
    return;
  }
  await prisma.adminAuthThrottle.update({
    where: { key },
    data: { count: { increment: 1 } }
  });
}

async function resetThrottle(key: string): Promise<void> {
  await prisma.adminAuthThrottle.deleteMany({ where: { key } });
}

function viewFor(
  email: string,
  expiresAt: Date,
  resendCount: number,
  expired = false
): AdminMfaView {
  return {
    method: ADMIN_MFA_METHOD,
    expiresAt: expiresAt.toISOString(),
    destination: maskEmail(email),
    canResend: resendCount < ADMIN_MAX_MFA_RESENDS,
    expired
  };
}

async function deliverCode(email: string, code: string): Promise<boolean> {
  try {
    await sendMail(
      {
        to: email,
        subject: 'Your Nabdew admin verification code',
        text: [
          `Your Nabdew administration verification code is ${code}.`,
          'It expires in 5 minutes.',
          'If you did not try to sign in, you can ignore this email.'
        ].join('\n')
      },
      { sensitive: true }
    );
    return true;
  } catch {
    logger.error('Admin verification email could not be sent');
    return false;
  }
}

async function issueChallenge(
  user: ChallengeUser,
  existingId?: string
): Promise<{ challengeId: string; view: AdminMfaView } | AdminAuthResult> {
  const code = randomInt(0, 1_000_000).toString().padStart(ADMIN_MFA_DIGITS, '0');
  const expiresAt = new Date(Date.now() + ADMIN_MFA_TTL_MS);
  const sentAt = new Date();
  const delivered = await deliverCode(user.email, code);
  if (!delivered) return failure('unavailable');

  const codeHash = hashMfaCode(code);
  if (existingId) {
    const updated = await prisma.adminMfaChallenge.update({
      where: { id: existingId },
      data: {
        codeHash,
        expiresAt,
        sentAt,
        attempts: 0,
        resendCount: { increment: 1 }
      },
      select: { resendCount: true }
    });
    return { challengeId: existingId, view: viewFor(user.email, expiresAt, updated.resendCount) };
  }

  const challengeId = newId();
  await prisma.adminMfaChallenge.deleteMany({ where: { userId: user.id, consumedAt: null } });
  await prisma.adminMfaChallenge.create({
    data: {
      id: challengeId,
      userId: user.id,
      codeHash,
      method: ADMIN_MFA_METHOD,
      expiresAt,
      sentAt,
      maxAttempts: ADMIN_MAX_MFA_ATTEMPTS
    }
  });
  return { challengeId, view: viewFor(user.email, expiresAt, 0) };
}

function isFailure(result: { challengeId: string; view: AdminMfaView } | AdminAuthResult): result is AdminAuthResult {
  return 'ok' in result;
}

export async function beginAdminLogin(input: {
  email: string;
  password: string;
  ip?: string;
  userAgent?: string;
}): Promise<AdminAuthResult> {
  try {
    const fieldErrors = validateAdminCredentials({
      email: input.email ?? '',
      password: input.password ?? ''
    });
    if (fieldErrors) return failure('invalid_input', { fieldErrors });

    const email = normalizeAdminEmail(input.email);
    const emailKey = throttleKey('admin-login', email);
    const ipKey = input.ip ? throttleKey('admin-login-ip', input.ip) : undefined;
    if (
      (await isThrottled(emailKey, ADMIN_LOGIN_WINDOW_MS, ADMIN_LOGIN_MAX_FAILURES)) ||
      (ipKey ? await isThrottled(ipKey, ADMIN_LOGIN_WINDOW_MS, ADMIN_LOGIN_MAX_IP_FAILURES) : false)
    ) {
      return failure('rate_limited');
    }

    const user = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        isVerified: true
      }
    });
    const account = user
      ? await prisma.authAccount.findFirst({
          where: { userId: user.id, providerId: 'credential' },
          select: { password: true }
        })
      : null;
    const matches = await passwordMatches(account?.password, input.password);
    const decision = classifyAdminLogin({
      passwordMatches: matches,
      account: user
        ? { role: user.role, isActive: user.isActive, isVerified: user.isVerified }
        : null
    });

    if (decision.status === 'invalid_credentials') {
      await bumpThrottle(emailKey, ADMIN_LOGIN_WINDOW_MS);
      if (ipKey) await bumpThrottle(ipKey, ADMIN_LOGIN_WINDOW_MS);
      return failure('invalid_credentials');
    }

    await resetThrottle(emailKey);
    if (decision.status === 'unauthorized' || !user) return failure('unauthorized');

    const issued = await issueChallenge(user);
    if (isFailure(issued)) return issued;
    return {
      ok: true,
      status: 'mfa_required',
      mfa: issued.view,
      cookies: [mfaCookie(issued.challengeId)],
      clear: [ADMIN_SESSION_COOKIE]
    };
  } catch {
    logger.error('Admin login could not be completed');
    return failure('unavailable');
  }
}

export async function verifyAdminMfa(input: {
  challengeId: string | undefined;
  code: string;
  ip?: string;
  userAgent?: string;
}): Promise<AdminAuthResult> {
  try {
    if (!input.challengeId) return failure('mfa_missing', { clear: [ADMIN_MFA_COOKIE] });
    const fieldErrors = validateMfaCode(input.code ?? '');
    if (fieldErrors) return failure('invalid_input', { fieldErrors });

    const challenge = await prisma.adminMfaChallenge.findUnique({
      where: { id: input.challengeId },
      include: {
        user: {
          select: {
            id: true,
            role: true,
            isActive: true,
            isVerified: true
          }
        }
      }
    });

    const now = Date.now();
    const codeMatches = challenge ? sameHex(hashMfaCode(input.code), challenge.codeHash) : false;
    const decision = classifyMfaAttempt({
      found: Boolean(challenge),
      consumed: Boolean(challenge?.consumedAt),
      expiresAt: challenge?.expiresAt.getTime() ?? 0,
      attempts: challenge?.attempts ?? 0,
      maxAttempts: challenge?.maxAttempts ?? ADMIN_MAX_MFA_ATTEMPTS,
      codeMatches,
      now
    });

    if (!challenge || decision === 'missing') {
      return failure('mfa_missing', { clear: [ADMIN_MFA_COOKIE] });
    }
    if (decision === 'expired') return failure('mfa_expired');
    if (decision === 'locked') {
      await prisma.adminMfaChallenge.update({
        where: { id: challenge.id },
        data: { attempts: { increment: 1 }, consumedAt: new Date() }
      });
      return failure('mfa_locked', { clear: [ADMIN_MFA_COOKIE] });
    }
    if (decision === 'invalid') {
      await prisma.adminMfaChallenge.update({
        where: { id: challenge.id },
        data: { attempts: { increment: 1 } }
      });
      return failure('mfa_invalid');
    }

    const consumed = await prisma.adminMfaChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null },
      data: { consumedAt: new Date(), attempts: { increment: 1 } }
    });
    if (consumed.count !== 1) return failure('mfa_missing', { clear: [ADMIN_MFA_COOKIE] });

    const sessionDecision = classifyAdminSession({
      session: {
        expiresAt: now + ADMIN_SESSION_TTL_MS,
        role: challenge.user.role,
        isActive: challenge.user.isActive,
        isVerified: challenge.user.isVerified
      },
      now
    });
    if (sessionDecision !== 'ok') return failure('unauthorized', { clear: [ADMIN_MFA_COOKIE] });

    const token = randomBytes(32).toString('base64url');
    await prisma.adminSession.create({
      data: {
        id: newId(),
        userId: challenge.user.id,
        tokenHash: hashSessionToken(token),
        expiresAt: new Date(now + ADMIN_SESSION_TTL_MS),
        userAgent: input.userAgent?.slice(0, 255) || null,
        ipAddress: input.ip?.slice(0, 64) || null
      }
    });
    await prisma.user.update({
      where: { id: challenge.user.id },
      data: { lastLogin: new Date(now) }
    });

    return {
      ok: true,
      status: 'authenticated',
      cookies: [sessionCookie(token)],
      clear: [ADMIN_MFA_COOKIE]
    };
  } catch {
    logger.error('Admin MFA verification could not be completed');
    return failure('unavailable');
  }
}

export async function resendAdminMfa(challengeId: string | undefined): Promise<AdminAuthResult> {
  try {
    if (!challengeId) return failure('mfa_missing', { clear: [ADMIN_MFA_COOKIE] });
    const challenge = await prisma.adminMfaChallenge.findUnique({
      where: { id: challengeId },
      include: { user: { select: { id: true, email: true } } }
    });
    const decision = classifyMfaResend({
      found: Boolean(challenge),
      consumed: Boolean(challenge?.consumedAt),
      method: challenge?.method ?? '',
      resendCount: challenge?.resendCount ?? 0,
      maxResends: ADMIN_MAX_MFA_RESENDS,
      sentAt: challenge?.sentAt.getTime() ?? 0,
      now: Date.now(),
      cooldownMs: ADMIN_MFA_RESEND_COOLDOWN_MS
    });

    if (decision === 'missing' || !challenge) {
      return failure('mfa_missing', { clear: [ADMIN_MFA_COOKIE] });
    }
    if (decision === 'unsupported') return failure('unavailable');
    if (decision === 'cooldown') return failure('resend_cooldown');
    if (decision === 'limited') return failure('rate_limited');

    const issued = await issueChallenge(challenge.user, challenge.id);
    if (isFailure(issued)) return issued;
    return {
      ok: true,
      status: 'resent',
      mfa: issued.view,
      cookies: [mfaCookie(challenge.id)],
      clear: []
    };
  } catch {
    logger.error('Admin verification code could not be resent');
    return failure('unavailable');
  }
}

export async function readAdminMfaView(challengeId: string | undefined): Promise<AdminMfaView | null> {
  if (!challengeId) return null;
  const challenge = await prisma.adminMfaChallenge.findUnique({
    where: { id: challengeId },
    include: { user: { select: { email: true } } }
  });
  if (!challenge || challenge.consumedAt || challenge.method !== ADMIN_MFA_METHOD) return null;
  return viewFor(
    challenge.user.email,
    challenge.expiresAt,
    challenge.resendCount,
    challenge.expiresAt.getTime() <= Date.now()
  );
}

export async function resolveAdminSession(token: string | undefined): Promise<AdminSessionResult> {
  if (!token) return { status: 'missing' };
  const row = await prisma.adminSession.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          isActive: true,
          isVerified: true,
          createdAt: true
        }
      }
    }
  });
  if (!row) return { status: 'expired' };

  const decision = classifyAdminSession({
    session: {
      expiresAt: row.expiresAt.getTime(),
      role: row.user.role,
      isActive: row.user.isActive,
      isVerified: row.user.isVerified
    },
    now: Date.now()
  });
  if (decision !== 'ok') {
    await prisma.adminSession.delete({ where: { id: row.id } }).catch(() => undefined);
    return { status: decision === 'missing' ? 'expired' : decision };
  }

  return {
    status: 'ok',
    identity: {
      userId: row.user.id,
      email: row.user.email,
      name: row.user.name,
      role: 'admin',
      isAdmin: true,
      isActive: true,
      isVerified: true,
      createdAt: row.user.createdAt
    }
  };
}

export async function discardAdminMfa(challengeId: string | undefined): Promise<AdminAuthResult> {
  try {
    if (challengeId) await prisma.adminMfaChallenge.deleteMany({ where: { id: challengeId } });
  } catch {
    logger.error('Admin verification session could not be cleared');
  }
  return { ok: true, status: 'signed_out', cookies: [], clear: [ADMIN_MFA_COOKIE] };
}

export async function endAdminSession(token: string | undefined): Promise<AdminAuthResult> {
  try {
    if (token) {
      await prisma.adminSession.deleteMany({ where: { tokenHash: hashSessionToken(token) } });
    }
  } catch {
    logger.error('Admin sign-out could not be completed');
  }
  return {
    ok: true,
    status: 'signed_out',
    cookies: [],
    clear: [ADMIN_SESSION_COOKIE, ADMIN_MFA_COOKIE]
  };
}

export function readRequestCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
}
