import { AuthForm } from '@/features/auth/auth-form';

export const metadata = { title: 'Verify email' };

export default async function Page({
  searchParams
}: {
  searchParams: Promise<{ verified?: string }>;
}) {
  const query = await searchParams;
  return <AuthForm mode="verify" verified={query.verified === 'true'} />;
}
