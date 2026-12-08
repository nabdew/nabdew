import { redirect } from 'next/navigation';
import { AdminPortalShell } from '@/components/admin-auth/AdminPortalShell';
import { currentAdminSession } from '@/lib/admin-auth/admin-auth.service';
import { ADMIN_LOGIN_PATH, adminPortalEntry } from '@/lib/admin-auth/admin-auth.validation';

export default async function AdminPortalLayout({ children }: { children: React.ReactNode }) {
  const session = await currentAdminSession();
  if (session.status !== 'ok') redirect(adminPortalEntry(session.status) ?? ADMIN_LOGIN_PATH);

  return (
    <AdminPortalShell name={session.identity.name} email={session.identity.email}>
      {children}
    </AdminPortalShell>
  );
}
