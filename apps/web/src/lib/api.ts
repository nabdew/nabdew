import 'server-only';
import { headers } from 'next/headers';
import { requireIdentity } from '@/server/identity';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

/**
 * Server-only authenticated gateway. It forwards the session cookie and keeps
 * the API's authorization decisions intact; the browser never talks to Nest
 * directly.
 */
export async function api<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  await requireIdentity();
  if (!endpoint.startsWith('/api/v1/') || endpoint.includes('..')) {
    throw new Error('Invalid API operation');
  }

  const incoming = await headers();
  const outgoing = new Headers(options.headers);
  outgoing.set('cookie', incoming.get('cookie') || '');
  outgoing.set('origin', process.env.BETTER_AUTH_URL || 'http://localhost:3000');
  if (options.body && !(options.body instanceof FormData)) {
    outgoing.set('content-type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(new URL(endpoint, process.env.BACKEND_URL || 'http://localhost:3001'), {
      ...options,
      headers: outgoing,
      cache: 'no-store',
      signal: AbortSignal.timeout(15000)
    });
  } catch {
    throw new ApiError(503, 'The service is unavailable. Please try again.');
  }

  const data: unknown = response.status === 204 ? {} : await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'message' in data && typeof data.message === 'string'
        ? data.message.slice(0, 240)
        : 'The request could not be completed.';
    throw new ApiError(response.status, message);
  }
  return data as T;
}

export async function load<T>(endpoint: string): Promise<{ data?: T; error?: string }> {
  try {
    return { data: await api<T>(endpoint) };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return { error: error.message };
  }
}
