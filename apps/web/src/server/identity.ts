import 'server-only';
import { cache } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { resolveIdentity } from '@nabdew/shared/betterAuth';

export type Identity = NonNullable<Awaited<ReturnType<typeof resolveIdentity>>>['identity'];

const getIdentity = cache(async () => resolveIdentity(await headers()));

/**
 * Page-level access control. SessionGuard on the API is still the authority for
 * data; this only decides which screen a person should see.
 */
export async function requireIdentity(access: 'user' | 'admin' = 'user'): Promise<Identity> {
  const auth = await getIdentity();
  if (!auth) redirect('/login');
  if (access === 'admin' && auth.identity.role !== 'admin') redirect('/dashboard');
  return auth.identity;
}

export async function currentIdentity(): Promise<Identity | null> {
  const auth = await getIdentity();
  return auth?.identity ?? null;
}
