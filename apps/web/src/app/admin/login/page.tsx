import { redirect } from 'next/navigation';
import { AdminAuthLayout } from '@/components/admin-auth/AdminAuthLayout';
import { AdminLoginForm } from '@/components/admin-auth/AdminLoginForm';
import { currentAdminSession } from '@/lib/admin-auth/admin-auth.service';
import { ADMIN_HOME_PATH, adminLoginNotice } from '@/lib/admin-auth/admin-auth.validation';

export const metadata = { title: 'Admin Portal' };

export default async function AdminLoginPage({
  searchParams
}: {
  searchParams: Promise<{ reason?: string | string[] }>;
}) {
  const session = await currentAdminSession();
  if (session.status === 'ok') redirect(ADMIN_HOME_PATH);

  const query = await searchParams;
  const reason = Array.isArray(query.reason) ? query.reason[0] : query.reason;
  return (
    <AdminAuthLayout>
      <AdminLoginForm notice={adminLoginNotice(reason)} />
    </AdminAuthLayout>
  );
}
