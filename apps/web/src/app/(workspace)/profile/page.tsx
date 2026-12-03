import { PageHeading } from '@/components/layout/workspace-shell';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ProfileForm } from '@/features/profile/profile-form';
import { updateProfile } from '@/features/profile/actions';
import { api } from '@/lib/api';
import { formatDate, initials } from '@/lib/utils';
import type { User } from '@/lib/types';

export const metadata = { title: 'Profile' };

export default async function ProfilePage() {
  const me = await api<User>('/api/v1/users/me');

  return (
    <div>
      <PageHeading
        eyebrow="Account"
        title="Your profile"
        description="The details teammates see, and the settings behind them."
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
        <Card>
          <CardHeader>
            <CardTitle>Personal details</CardTitle>
            <CardDescription>Changes apply the next time a page loads.</CardDescription>
          </CardHeader>
          <CardContent>
            <ProfileForm user={me} action={updateProfile} />
          </CardContent>
        </Card>

        <div className="flex flex-col gap-4">
          <Card>
            <CardContent className="flex flex-col items-center py-2 text-center">
              <span className="flex size-16 items-center justify-center rounded-full bg-brand-green font-heading text-xl font-semibold text-brand-lime">
                {initials(me.name)}
              </span>
              <p className="mt-3 font-medium">{me.name}</p>
              <p className="text-sm text-muted-foreground">{me.email}</p>
              <div className="mt-3 flex gap-2">
                <Badge variant={me.role === 'admin' ? 'default' : 'secondary'}>
                  {me.role === 'admin' ? 'Administrator' : 'Member'}
                </Badge>
                <Badge variant={me.isVerified ? 'success' : 'warning'}>
                  {me.isVerified ? 'Verified' : 'Unverified'}
                </Badge>
              </div>
            </CardContent>
          </Card>

          <Card className="gap-3 py-5">
            <CardContent className="text-sm">
              <p className="text-xs tracking-wide text-muted-foreground uppercase">Member since</p>
              <p className="mt-1 font-medium">{formatDate(me.createdAt)}</p>
              <p className="mt-4 text-xs tracking-wide text-muted-foreground uppercase">
                Last sign-in
              </p>
              <p className="mt-1 font-medium">{me.lastLogin ? formatDate(me.lastLogin) : '—'}</p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
