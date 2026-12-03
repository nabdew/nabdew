/**
 * Boot-time environment validation.
 *
 * Call as early as possible so the process exits with a clear [FATAL] message
 * instead of failing later inside a request.
 */
import logger from './logger';

const INSECURE_DEFAULTS = [
  'your-super-secret-jwt-key-change-in-production',
  'your-secret-key',
  'change-me',
  'secret',
  'password'
];

export interface RequireEnvOptions {
  serviceName?: string;
  insecureDefaults?: string[];
}

export function requireEnv(keys: string[], options: RequireEnvOptions = {}): void {
  const { serviceName, insecureDefaults = INSECURE_DEFAULTS } = options;
  const tag = serviceName ? `[${serviceName}] ` : '';

  for (const key of keys) {
    if (!process.env[key]) {
      logger.error(`${tag}[FATAL] Missing required environment variable: ${key}`);
      process.exit(1);
    }
  }

  if (process.env.NODE_ENV === 'production') {
    for (const key of keys) {
      const value = process.env[key];
      if (value && insecureDefaults.includes(value)) {
        logger.error(
          `${tag}[FATAL] ${key} is set to an insecure default. Set a real secret before running in production.`
        );
        process.exit(1);
      }
    }
  }
}

/** Origins allowed to call the API with credentials. */
export function trustedOrigins(): string[] {
  return (process.env.AUTH_TRUSTED_ORIGINS || process.env.APP_URL || 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
    .map((origin) => new URL(origin).origin);
}
