import Link from 'next/link';
import {
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  CircleUserRound,
  ShieldCheck,
  UserCheck,
  UsersRound
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { PageHeading } from '@/components/layout/workspace-shell';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import type { User, UserStats } from '@/lib/types';

export const metadata = { title: 'Dashboard' };

export default async function DashboardPage() {
  const me = await api<User>('/api/v1/users/me');
  const admin = me.role === 'admin';
  let stats: UserStats | null = null;
  if (admin) {
    stats = await api<UserStats>('/api/v1/users/stats').catch(() => null);
  }

  const completeness = [
    Boolean(me.profile?.jobTitle),
    Boolean(me.profile?.company),
    Boolean(me.profile?.bio),
    Boolean(me.profile?.timezone && me.profile.timezone !== 'UTC')
  ];
  const filled = completeness.filter(Boolean).length;

  return (
    <div>
      <PageHeading
        eyebrow="Workspace"
        title={`Welcome back, ${me.name.split(' ')[0]}.`}
        description="Your account at a glance, and the next useful thing to do."
        actions={
          <Button asChild variant="outline">
            <Link href="/profile">
              Edit profile <ArrowRight />
            </Link>
          </Button>
        }
      />

      {!me.isVerified && (
        <Alert variant="destructive" className="mb-6">
          <AlertDescription>
            Your email is not verified yet. Open the verification link we sent, or request a new one
            from the{' '}
            <Link href="/verify-email" className="underline underline-offset-4">
              verify page
            </Link>
            .
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>Account</CardDescription>
            <CardTitle className="flex items-center gap-2">
              <BadgeCheck className="size-5 text-[#166344]" />
              {me.isVerified ? 'Verified' : 'Unverified'}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {me.email}
            <div className="mt-3 flex items-center gap-2">
              <Badge variant={admin ? 'default' : 'secondary'}>
                {admin ? 'Administrator' : 'Member'}
              </Badge>
              <Badge variant={me.isActive ? 'success' : 'destructive'}>
                {me.isActive ? 'Active' : 'Inactive'}
              </Badge>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardDescription>Profile</CardDescription>
            <CardTitle className="flex items-center gap-2">
              <CircleUserRound className="size-5 text-brand-green" />
              {filled} of 4 details
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-[linear-gradient(90deg,#123d32,#2f7a5f_70%,#d5f45b)]"
                style={{ width: `${(filled / 4) * 100}%` }}
              />
            </div>
            <p className="mt-3 text-sm text-muted-foreground">
              {filled === 4
                ? 'Everything a teammate needs to know.'
                : 'Add a role, company, bio and timezone.'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardDescription>Member since</CardDescription>
            <CardTitle className="flex items-center gap-2">
              <CalendarDays className="size-5 text-brand-green" />
              {formatDate(me.createdAt)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Last sign-in: {me.lastLogin ? formatDate(me.lastLogin) : 'first session'}
          </CardContent>
        </Card>
      </div>

      {admin && stats && (
        <section className="mt-8">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold">Across Nabdew</h2>
            <Button asChild variant="ghost" size="sm">
              <Link href="/admin/users">
                Manage users <ArrowRight />
              </Link>
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'Total accounts', value: stats.total, icon: UsersRound },
              { label: 'Active', value: stats.active, icon: UserCheck },
              { label: 'Verified', value: stats.verified, icon: ShieldCheck },
              { label: 'Joined this week', value: stats.joinedThisWeek, icon: BadgeCheck }
            ].map(({ label, value, icon: Icon }) => (
              <Card key={label} className="gap-3 py-4">
                <CardContent className="flex items-center justify-between">
                  <div>
                    <p className="text-xs tracking-wide text-muted-foreground uppercase">{label}</p>
                    <p className="mt-1 font-heading text-2xl font-semibold">{value}</p>
                  </div>
                  <Icon className="size-5 text-brand-green" />
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      )}

      <section className="mt-8 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Make the account yours</CardTitle>
            <CardDescription>Two minutes now saves a dozen questions later.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            {[
              ['Confirm your email', me.isVerified],
              ['Add a job title', Boolean(me.profile?.jobTitle)],
              ['Write a short bio', Boolean(me.profile?.bio)],
              ['Set your timezone', Boolean(me.profile?.timezone && me.profile.timezone !== 'UTC')]
            ].map(([label, done]) => (
              <div key={String(label)} className="flex items-center gap-3">
                <span
                  className={
                    done
                      ? 'flex size-5 items-center justify-center rounded-full bg-[#166344]/12 text-[#166344]'
                      : 'flex size-5 items-center justify-center rounded-full border border-border text-muted-foreground'
                  }
                >
                  {done ? '✓' : ''}
                </span>
                <span className={done ? 'text-muted-foreground line-through' : ''}>{label}</span>
              </div>
            ))}
            <Button asChild variant="outline" className="mt-2 self-start">
              <Link href="/profile">Open profile</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>How access works here</CardTitle>
            <CardDescription>The short version, so nobody has to guess.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 text-sm text-muted-foreground">
            <p>
              <span className="font-medium text-foreground">Members</span> get a dashboard and their
              own profile. <span className="font-medium text-foreground">Administrators</span> can
              additionally search accounts, change roles, and deactivate people who have left.
            </p>
            <p>
              Sessions live in an HttpOnly cookie for seven days. Deactivating an account revokes
              its sessions immediately.
            </p>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
