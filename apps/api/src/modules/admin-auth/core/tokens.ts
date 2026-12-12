import { createHash, createHmac, randomBytes } from 'node:crypto';

/**
 * Opaque bearer secrets (session cookies, MFA challenge references).
 *
 * 256 bits from the CSPRNG, base64url encoded (43 chars). Only the SHA-256 of a
 * token is stored, so a database read does not yield usable sessions. A fast
 * hash is sufficient because the input is uniformly random, not a password.
 */
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function isWellFormedToken(value: unknown): value is string {
  return typeof value === 'string' && TOKEN_PATTERN.test(value);
}

/**
 * Keyed fingerprint for values that must be correlated without being stored,
 * e.g. an attempted email in throttle keys and audit rows.
 */
export function fingerprint(secret: string, purpose: string, value: string): string {
  return createHmac('sha256', secret)
    .update(`${purpose}\u0000${value}`, 'utf8')
    .digest('hex')
    .slice(0, 32);
}

/** Lowercase, trimmed, NFC — the single canonical form for admin emails. */
export function normalizeEmail(email: string): string {
  return email.normalize('NFC').trim().toLowerCase();
}
