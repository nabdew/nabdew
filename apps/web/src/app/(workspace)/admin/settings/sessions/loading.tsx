import { PageHeading } from '@/components/layout/workspace-shell';
import { SessionsLoadingSkeleton } from '@/components/admin-sessions/SessionsLoadingSkeleton';

export default function LoadingAdminSessions() {
  return (
    <div>
      <PageHeading
        eyebrow="Administration"
        title="Active sessions"
        description="Review the devices signed in to your administrator account, and sign out any you no longer trust."
      />
      <SessionsLoadingSkeleton />
    </div>
  );
}
