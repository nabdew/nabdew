import { redirect } from 'next/navigation';
import { AdminSessionsPage } from '@/components/admin-sessions/AdminSessionsPage';
import { sessionFailureRedirect } from '@/lib/admin-sessions/admin-sessions.policy';
import { loadAdminSessions } from '@/lib/admin-sessions/admin-sessions.service';
import { requireIdentity } from '@/server/identity';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Active sessions' };

export default async function AdminSessionsRoute() {
  await requireIdentity('admin');
  const result = await loadAdminSessions();
  if (!result.ok && result.code === 'unauthenticated') {
    redirect(sessionFailureRedirect('unauthenticated') ?? '/login');
  }
  return <AdminSessionsPage initial={result} />;
}
