import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { requireIdentity } from '@/server/identity';

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const identity = await requireIdentity();
  return <WorkspaceShell identity={identity}>{children}</WorkspaceShell>;
}
