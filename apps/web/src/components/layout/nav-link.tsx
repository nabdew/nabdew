'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  MonitorSmartphone,
  UserRound,
  UsersRound,
  type LucideIcon
} from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Icons are named, never passed as component references: the sidebar is a
 * server component, and a function cannot cross into a client component.
 */
const icons: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard,
  profile: UserRound,
  users: UsersRound,
  sessions: MonitorSmartphone
};

export function NavLink({
  href,
  label,
  icon,
  tone = 'light'
}: {
  href: string;
  label: string;
  icon: keyof typeof icons;
  tone?: 'light' | 'dark';
}) {
  const pathname = usePathname();
  const active = pathname === href || pathname.startsWith(`${href}/`);
  const Icon = icons[icon] ?? LayoutDashboard;

  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
        tone === 'dark'
          ? active
            ? 'bg-sidebar-accent text-sidebar-foreground shadow-[inset_0_0_0_1px_rgba(213,244,91,0.22)]'
            : 'text-sidebar-foreground/60 hover:bg-white/10 hover:text-sidebar-foreground'
          : active
            ? 'bg-brand-green text-brand-canvas shadow-[0_6px_16px_-10px_rgba(18,61,50,0.8)]'
            : 'text-muted-foreground hover:bg-muted hover:text-foreground'
      )}
    >
      <Icon
        className={cn(
          'size-4',
          active
            ? 'text-brand-lime'
            : tone === 'dark'
              ? 'text-sidebar-foreground/45'
              : 'text-muted-foreground'
        )}
      />
      {label}
    </Link>
  );
}
