import Link from 'next/link';
import { Search, ShieldCheck, UserCheck, UsersRound } from 'lucide-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table';
import { PageHeading } from '@/components/layout/workspace-shell';
import { ActiveControl, RoleControl } from '@/features/admin/user-controls';
import { api } from '@/lib/api';
import { formatDate, initials } from '@/lib/utils';
import { requireIdentity } from '@/server/identity';
import type { Role, UserList, UserStats } from '@/lib/types';

export const metadata = { title: 'Users' };

type Params = {
  search?: string;
  role?: string;
  status?: string;
  page?: string;
};

export default async function AdminUsersPage({
  searchParams
}: {
  searchParams: Promise<Params>;
}) {
  const me = await requireIdentity('admin');
  const query = await searchParams;

  const search = (query.search ?? '').slice(0, 80);
  const role: Role | undefined = query.role === 'admin' || query.role === 'user' ? query.role : undefined;
  const status =
    query.status === 'active' || query.status === 'inactive' ? query.status : undefined;
  const page = Math.max(1, Number(query.page) || 1);

  const params = new URLSearchParams({ page: String(page) });
  if (search) params.set('search', search);
  if (role) params.set('role', role);
  if (status) params.set('status', status);

  const [list, stats] = await Promise.all([
    api<UserList>(`/api/v1/users?${params.toString()}`).catch((error: unknown) => ({
      error: error instanceof Error ? error.message : 'Unable to load users.'
    })),
    api<UserStats>('/api/v1/users/stats').catch(() => null)
  ]);

  const filtered = Boolean(search || role || status);
  const hrefFor = (nextPage: number) => {
    const next = new URLSearchParams(params);
    next.set('page', String(nextPage));
    return `/admin/users?${next.toString()}`;
  };

  return (
    <div>
      <PageHeading
        eyebrow="Administration"
        title="People"
        description="Search accounts, change roles, and deactivate people who no longer need access."
      />

      {stats && (
        <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'Accounts', value: stats.total, icon: UsersRound },
            { label: 'Active', value: stats.active, icon: UserCheck },
            { label: 'Verified', value: stats.verified, icon: ShieldCheck },
            { label: 'Admins', value: stats.admins, icon: ShieldCheck }
          ].map(({ label, value, icon: Icon }) => (
            <Card key={label} className="gap-2 py-4">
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
      )}

      <Card className="gap-0 py-0">
        <CardContent className="border-b border-border/60 p-4">
          <form action="/admin/users" method="GET" className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                name="search"
                defaultValue={search}
                placeholder="Search by name or email"
                aria-label="Search users"
                className="h-10 w-full rounded-lg border border-input bg-card pr-3 pl-9 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                name="role"
                defaultValue={role ?? ''}
                aria-label="Filter by role"
                className="h-10 rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring"
              >
                <option value="">All roles</option>
                <option value="user">Members</option>
                <option value="admin">Administrators</option>
              </select>
              <select
                name="status"
                defaultValue={status ?? ''}
                aria-label="Filter by status"
                className="h-10 rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring"
              >
                <option value="">All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
              <Button type="submit" variant="secondary">
                Filter
              </Button>
              {filtered && (
                <Button asChild variant="ghost">
                  <Link href="/admin/users">Clear</Link>
                </Button>
              )}
            </div>
          </form>
        </CardContent>

        {'error' in list ? (
          <div className="p-4">
            <Alert variant="destructive">
              <AlertDescription>{list.error}</AlertDescription>
            </Alert>
          </div>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Person</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Joined</TableHead>
                  <TableHead>Last sign-in</TableHead>
                  <TableHead className="text-right">Access</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.items.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="py-12 text-center text-muted-foreground">
                      No accounts match those filters.
                    </TableCell>
                  </TableRow>
                )}
                {list.items.map((user) => {
                  const isSelf = user.id === me.userId;
                  return (
                    <TableRow key={user.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <Avatar>
                            <AvatarFallback>{initials(user.name)}</AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <p className="flex items-center gap-2 font-medium">
                              {user.name}
                              {isSelf && <Badge variant="secondary">You</Badge>}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <RoleControl id={user.id} role={user.role} isSelf={isSelf} />
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-1">
                          <Badge variant={user.isActive ? 'success' : 'destructive'}>
                            {user.isActive ? 'Active' : 'Inactive'}
                          </Badge>
                          <Badge variant={user.isVerified ? 'outline' : 'warning'}>
                            {user.isVerified ? 'Verified' : 'Unverified'}
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {formatDate(user.createdAt)}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {user.lastLogin ? formatDate(user.lastLogin) : '—'}
                      </TableCell>
                      <TableCell className="text-right">
                        {isSelf ? (
                          <span className="text-xs text-muted-foreground">Current account</span>
                        ) : (
                          <ActiveControl id={user.id} isActive={user.isActive} />
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>

            <div className="flex items-center justify-between gap-3 border-t border-border/60 p-4 text-sm text-muted-foreground">
              <p>
                {list.total} {list.total === 1 ? 'account' : 'accounts'} · page {list.page} of{' '}
                {list.pages}
              </p>
              <div className="flex gap-2">
                {list.page > 1 && (
                  <Button asChild variant="outline" size="sm">
                    <Link href={hrefFor(list.page - 1)}>Previous</Link>
                  </Button>
                )}
                {list.page < list.pages && (
                  <Button asChild variant="outline" size="sm">
                    <Link href={hrefFor(list.page + 1)}>Next</Link>
                  </Button>
                )}
              </div>
            </div>
          </>
        )}
      </Card>

      <p className="mt-4 text-sm text-muted-foreground">
        Deactivating an account signs the person out immediately. You cannot deactivate or demote
        your own account.
      </p>
    </div>
  );
}
