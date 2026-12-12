import logger from '../../../shared/logger';
import { trustedOrigins } from '../../../shared/env';
import { AdminAuthEngine, defaultAdminAuthConfig } from './core/engine';
import { PasswordHasher } from './core/password-hasher';
import { AdminReauthService } from './core/reauth';
import { parseReauthFactors } from './core/sensitive-actions';
import { AdminSessionManager } from './core/sessions';
import { SecretBox } from './core/secret-box';
import { Throttle } from './core/throttle';
import {
  PrismaAdminAuditSink,
  PrismaAdminAuthStore,
  PrismaThrottleStore
} from './admin-auth.prisma-store';

/** Values the HTTP layer needs; resolved once at boot. */
export interface AdminAuthSettings {
  cookie: {
    name: string;
    secure: boolean;
    maxAgeMs: number;
  };
  trustedOrigins: string[];
}

type Env = Record<string, string | undefined>;

const INSECURE = new Set(['change-me', 'secret', 'password', 'changeme']);

function minutes(value: string | undefined, fallback: number, min: number, max: number): number {
  const parsed = value === undefined || value === '' ? fallback : Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`Admin auth duration must be an integer between ${min} and ${max} minutes`);
  }
  return parsed;
}

function sessionMinutes(env: Env) {
  return {
    ttl: minutes(env.ADMIN_SESSION_TTL_MINUTES, 480, 15, 1440),
    idle: minutes(env.ADMIN_SESSION_IDLE_MINUTES, 30, 5, 240)
  };
}

export function loadAdminAuthSettings(env: Env = process.env): AdminAuthSettings {
  const appUrl = new URL(env.APP_URL || 'http://localhost:3000');
  const production = env.NODE_ENV === 'production';
  if (production && appUrl.protocol !== 'https:') {
    throw new Error('Admin authentication requires an HTTPS APP_URL in production');
  }
  const secure = production || appUrl.protocol === 'https:';
  return {
    cookie: {
      // `__Host-` makes browsers refuse the cookie unless it is Secure, Path=/
      // and has no Domain, so a sibling subdomain cannot plant or overwrite it.
      name: secure ? '__Host-nabdew_admin_session' : 'nabdew_admin_session',
      secure,
      maxAgeMs: sessionMinutes(env).ttl * 60_000
    },
    trustedOrigins: trustedOrigins()
  };
}

export interface AdminAuthServices {
  engine: AdminAuthEngine;
  sessions: AdminSessionManager;
  reauth: AdminReauthService;
  /** Minutes between cleanup runs; 0 disables the in-process job. */
  cleanupIntervalMinutes: number;
}

/**
 * Build the production admin auth services from the environment. One store,
 * throttle and audit sink are shared, so every service sees the same state.
 * Throws (and so blocks boot) on weak or invalid configuration.
 */
export function createAdminAuthServices(env: Env = process.env): AdminAuthServices {
  const fingerprintSecret = env.ADMIN_AUTH_SECRET || '';
  if (fingerprintSecret.length < 32 || INSECURE.has(fingerprintSecret)) {
    throw new Error('ADMIN_AUTH_SECRET must contain at least 32 random characters');
  }
  if (fingerprintSecret === env.BETTER_AUTH_SECRET) {
    throw new Error('ADMIN_AUTH_SECRET must differ from BETTER_AUTH_SECRET');
  }
  const secretBox = new SecretBox(
    SecretBox.parseKey(env.ADMIN_MFA_ENCRYPTION_KEY, 'ADMIN_MFA_ENCRYPTION_KEY'),
    env.ADMIN_MFA_ENCRYPTION_KEY_PREVIOUS
      ? [
          SecretBox.parseKey(
            env.ADMIN_MFA_ENCRYPTION_KEY_PREVIOUS,
            'ADMIN_MFA_ENCRYPTION_KEY_PREVIOUS'
          )
        ]
      : []
  );

  const { ttl, idle } = sessionMinutes(env);
  const store = new PrismaAdminAuthStore();
  const audit = new PrismaAdminAuditSink();
  const throttle = new Throttle(new PrismaThrottleStore(), () => new Date());
  const hasher = new PasswordHasher();
  const onAuditError = (error: unknown) =>
    logger.error('Admin audit write failed', {
      message: error instanceof Error ? error.message : String(error)
    });
  const config = defaultAdminAuthConfig({
    fingerprintSecret,
    issuer: env.ADMIN_MFA_ISSUER || 'Nabdew Admin',
    sessionTtlMs: ttl * 60_000,
    sessionIdleMs: idle * 60_000
  });

  const engine = new AdminAuthEngine({
    store,
    audit,
    throttle,
    hasher,
    secretBox,
    config,
    onAuditError,
    onInfrastructureError: (error) =>
      logger.error('Admin session validation unavailable; request refused', {
        message: error instanceof Error ? error.message : String(error)
      })
  });

  const sessions = new AdminSessionManager({
    store,
    audit,
    throttle,
    onAuditError,
    policy: {
      sessionIdleMs: config.sessionIdleMs,
      mutationsPerAdmin: { limit: 30, windowMs: 15 * 60_000, blockMs: 15 * 60_000 }
    }
  });

  const reauth = new AdminReauthService({
    store,
    audit,
    throttle,
    hasher,
    secretBox,
    onAuditError,
    policy: {
      factors: parseReauthFactors(env.ADMIN_REAUTH_FACTORS),
      challengeTtlMs: minutes(env.ADMIN_REAUTH_CHALLENGE_TTL_MINUTES, 5, 1, 15) * 60_000,
      grantTtlMs: minutes(env.ADMIN_REAUTH_GRANT_TTL_MINUTES, 5, 1, 15) * 60_000,
      maxAttempts: 5
    },
    limits: {
      startsPerSession: { limit: 20, windowMs: 15 * 60_000, blockMs: 15 * 60_000 },
      failuresPerAdmin: { limit: 5, windowMs: 15 * 60_000, blockMs: 15 * 60_000 }
    }
  });

  return {
    engine,
    sessions,
    reauth,
    cleanupIntervalMinutes: minutes(env.ADMIN_AUTH_CLEANUP_INTERVAL_MINUTES, 60, 0, 1440)
  };
}
