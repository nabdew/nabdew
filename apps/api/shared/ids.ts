import { randomUUID } from 'node:crypto';

/**
 * Identifiers are UUID v4 strings so PostgreSQL stores them as native `uuid`
 * columns. They are opaque to the API and the client.
 */
export function newId(): string {
  return randomUUID();
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** True for a well-formed UUID: the only id shape this application issues. */
export function isId(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}
