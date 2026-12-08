import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { sessionTitle } from '@/lib/admin-sessions/admin-sessions.policy';
import type { AdminSessionView } from '@/lib/admin-sessions/admin-sessions.types';
import { SessionDetails } from './SessionDetails';
import { SessionStatusBadge } from './SessionStatusBadge';

export function CurrentSessionCard({ session }: { session: AdminSessionView }) {
  const title = sessionTitle(session);

  return (
    <Card className="border-brand-green/20">
      <CardHeader className="gap-3">
        <SessionStatusBadge current />
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">
          {session.ipAddress ? `IP address ${session.ipAddress}` : 'IP address not provided'}
        </p>
        <SessionDetails session={session} />
      </CardContent>
    </Card>
  );
}
