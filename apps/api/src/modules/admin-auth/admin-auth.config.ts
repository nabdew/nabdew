import logger from '../../../shared/logger';
import { trustedOrigins } from '../../../shared/env';
import { AdminAuthEngine, defaultAdminAuthConfig } from './core/engine';
import { PasswordHasher } from './core/password-hasher';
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
    throw new Error(`Admin session duration must be an integer between ${min} and ${max} minutes`);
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

/** Build the production engine. Throws (and so blocks boot) on weak configuration. */
export function createAdminAuthEngine(env: Env = process.env): AdminAuthEngine {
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
  const throttleStore = new PrismaThrottleStore();
  return new AdminAuthEngine({
    store: new PrismaAdminAuthStore(),
    audit: new PrismaAdminAuditSink(),
    throttle: new Throttle(throttleStore, () => new Date()),
    hasher: new PasswordHasher(),
    secretBox,
    config: defaultAdminAuthConfig({
      fingerprintSecret,
      issuer: env.ADMIN_MFA_ISSUER || 'Nabdew Admin',
      sessionTtlMs: ttl * 60_000,
      sessionIdleMs: idle * 60_000
    }),
    onAuditError: (error) =>
      logger.error('Admin audit write failed', {
        message: error instanceof Error ? error.message : String(error)
      })
  });
}
