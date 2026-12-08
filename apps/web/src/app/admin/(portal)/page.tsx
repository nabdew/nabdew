import { ShieldCheck } from 'lucide-react';
import { redirect } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { PageHeading } from '@/components/layout/workspace-shell';
import { currentAdminSession } from '@/lib/admin-auth/admin-auth.service';
import { ADMIN_LOGIN_PATH, adminPortalEntry } from '@/lib/admin-auth/admin-auth.validation';

export const metadata = { title: 'Administration' };

export default async function AdminHomePage() {
  const session = await currentAdminSession();
  if (session.status !== 'ok') redirect(adminPortalEntry(session.status) ?? ADMIN_LOGIN_PATH);

  return (
    <div>
      <PageHeading
        eyebrow="Admin portal"
        title="Administration"
        description="The Nabdew workspace for merchants, subscriptions, orders, and day-to-day platform operations."
      />
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardContent className="flex flex-col gap-2">
            <p className="text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase">
              Signed in
            </p>
            <p className="text-xl font-semibold">{session.identity.name}</p>
            <p className="text-sm text-muted-foreground">{session.identity.email}</p>
            <Badge className="mt-2">Administrator</Badge>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex gap-3">
            <span className="h-fit rounded-lg bg-brand-lime/50 p-2 text-brand-green">
              <ShieldCheck className="size-5" aria-hidden />
            </span>
            <div>
              <p className="font-medium">Privileged session</p>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                This session was issued after multi-factor verification and is reserved for the
                administration workspace.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
