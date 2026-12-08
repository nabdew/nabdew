import { redirect } from 'next/navigation';
import { AdminAuthLayout } from '@/components/admin-auth/AdminAuthLayout';
import { AdminMfaForm } from '@/components/admin-auth/AdminMfaForm';
import { currentAdminSession, currentMfaChallenge } from '@/lib/admin-auth/admin-auth.service';
import { ADMIN_LOGIN_PATH, mfaScreenEntry } from '@/lib/admin-auth/admin-auth.validation';

export const metadata = { title: 'Verify sign-in' };

export default async function AdminMfaPage({
  searchParams
}: {
  searchParams: Promise<{ sent?: string | string[] }>;
}) {
  const session = await currentAdminSession();
  const challenge = await currentMfaChallenge();
  const destination = mfaScreenEntry({
    signedIn: session.status === 'ok',
    hasChallenge: Boolean(challenge)
  });
  if (destination) redirect(destination);
  if (!challenge) redirect(ADMIN_LOGIN_PATH);

  const query = await searchParams;
  const sent = Array.isArray(query.sent) ? query.sent[0] : query.sent;
  return (
    <AdminAuthLayout>
      <AdminMfaForm challenge={challenge} resent={sent === '1'} />
    </AdminAuthLayout>
  );
}
