import { Badge } from '@/components/ui/badge';

export function SessionStatusBadge({ current }: { current: boolean }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Badge variant="success">Active</Badge>
      {current ? <Badge>This device</Badge> : null}
    </div>
  );
}
