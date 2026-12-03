import type { IncomingHttpHeaders } from 'node:http';

/**
 * CommonJS-friendly bridge for Nest's guard. Loading Better Auth lazily keeps
 * the process boot order independent from the database.
 */
export async function resolveIdentity(headers: IncomingHttpHeaders | Headers) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod: typeof import('./betterAuth') = require('./betterAuth');
  return mod.resolveIdentity(headers);
}
