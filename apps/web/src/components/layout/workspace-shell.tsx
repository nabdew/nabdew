import Link from 'next/link';
import { LogOut } from 'lucide-react';
import { Logo, LogoMark } from '@/components/brand/logo';
import { NavLink } from '@/components/layout/nav-link';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { logout } from '@/features/auth/actions';
import { initials } from '@/lib/utils';
import type { Identity } from '@/server/identity';

export function WorkspaceShell({
  identity,
  children
}: {
  identity: Identity;
  children: React.ReactNode;
}) {
  const admin = identity.role === 'admin';
  const nav = [
    { href: '/dashboard', label: 'Dashboard', icon: 'dashboard' as const },
    { href: '/profile', label: 'Profile', icon: 'profile' as const },
    ...(admin
      ? [
          { href: '/admin/users', label: 'Users', icon: 'users' as const },
          { href: '/admin/settings/sessions', label: 'Sessions', icon: 'sessions' as const }
        ]
      : [])
  ];
  const roleBadge = admin ? 'Administrator' : 'Member';

  return (
    <div className="min-h-screen lg:pl-64">
      <a
        href="#main-content"
        className="sr-only fixed top-4 left-4 z-50 rounded-md bg-brand-lime px-4 py-2 font-medium text-brand-green focus:not-sr-only"
      >
        Skip to main content
      </a>

      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col overflow-hidden border-r border-sidebar-border bg-sidebar p-5 text-sidebar-foreground lg:flex">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(ellipse_80%_60%_at_0%_0%,rgba(213,244,91,0.12),transparent_70%)]"
        />
        <div className="relative mb-8 px-2">
          <Logo
            href="/dashboard"
            small
            className="text-sidebar-foreground [--logo-star:var(--brand-lime)]"
          />
        </div>

        <nav aria-label="Workspace" className="relative flex flex-1 flex-col gap-1">
          {nav.map((item) => (
            <NavLink key={item.href} {...item} tone="dark" />
          ))}
        </nav>

        <div className="relative rounded-xl border border-sidebar-border bg-white/[0.06] p-3">
          <div className="flex items-center gap-3">
            <Avatar>
              <AvatarFallback>{initials(identity.name)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-sidebar-foreground">
                {identity.name}
              </p>
              <p className="truncate text-xs text-sidebar-foreground/55">{identity.email}</p>
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between">
            <Badge
              variant={admin ? 'default' : 'secondary'}
              className={
                admin
                  ? 'border-brand-lime/25 bg-brand-lime/15 text-brand-lime'
                  : 'border-white/15 bg-white/10 text-sidebar-foreground'
              }
            >
              {roleBadge}
            </Badge>
            <form action={logout}>
              <Button
                type="submit"
                variant="ghost"
                size="icon"
                aria-label="Sign out"
                className="text-sidebar-foreground/70 hover:bg-white/10 hover:text-sidebar-foreground"
              >
                <LogOut />
              </Button>
            </form>
          </div>
        </div>
      </aside>

      <header className="sticky top-0 z-30 border-b border-border/70 bg-background/90 backdrop-blur lg:hidden">
        <div className="flex items-center justify-between px-4 py-3">
          <Logo href="/dashboard" small className="[--logo-star:var(--brand-green)]" />
          <form action={logout}>
            <Button type="submit" variant="ghost" size="sm" aria-label="Sign out">
              <LogOut /> Sign out
            </Button>
          </form>
        </div>
        <nav aria-label="Workspace" className="flex gap-1 overflow-x-auto px-3 pb-2">
          {nav.map((item) => (
            <NavLink key={item.href} {...item} />
          ))}
        </nav>
      </header>

      <main id="main-content" className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-8 sm:py-12">
        <div className="mb-8 flex items-center gap-2 text-sm text-muted-foreground lg:hidden">
          <LogoMark size={22} className="text-brand-green" />
          <span className="text-foreground">{identity.name}</span>
          <Badge variant={admin ? 'default' : 'secondary'}>{roleBadge}</Badge>
        </div>
        {children}
      </main>
    </div>
  );
}

export function PageHeading({
  eyebrow,
  title,
  description,
  actions
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && (
          <p className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-[0.16em] text-brand-green uppercase">
            <span aria-hidden className="h-px w-6 bg-brand-lime" />
            {eyebrow}
          </p>
        )}
        <h1 className="text-3xl font-semibold tracking-tight text-balance">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="text-sm font-medium text-muted-foreground underline-offset-4 hover:text-brand-green hover:underline"
    >
      {children}
    </Link>
  );
}
