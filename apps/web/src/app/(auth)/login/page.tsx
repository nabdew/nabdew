import { AuthForm } from '@/features/auth/auth-form';

export const metadata = { title: 'Sign in' };

export default async function Page({
  searchParams
}: {
  searchParams: Promise<{ verified?: string }>;
}) {
  const query = await searchParams;
  return <AuthForm mode="login" verified={query.verified === 'true'} />;
}
