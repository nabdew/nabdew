import { AuthForm } from '@/features/auth/auth-form';

export const metadata = { title: 'Reset password' };

export default async function Page({
  searchParams
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const query = await searchParams;
  return <AuthForm mode="reset" token={query.token} />;
}
