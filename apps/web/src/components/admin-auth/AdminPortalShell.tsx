import { LogOut } from 'lucide-react';
import { Logo } from '@/components/brand/logo';
import { Button } from '@/components/ui/button';
import { logoutAdmin } from '@/features/admin-auth/actions';

export function AdminPortalShell({
  name,
  email,
  children
}: {
  name: string;
  email: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background">
      <a
        href="#main-content"
        className="sr-only fixed top-4 left-4 z-50 rounded-md bg-brand-lime px-4 py-2 font-medium text-brand-green focus:not-sr-only"
      >
        Skip to main content
      </a>
      <header className="border-b border-brand-green/40 bg-brand-green text-brand-canvas">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 py-4 sm:px-8">
          <Logo href="/admin" small className="text-brand-canvas [--logo-star:var(--brand-lime)]" />
          <div className="flex items-center gap-3">
            <div className="hidden min-w-0 text-right sm:block">
              <p className="truncate text-sm font-medium">{name}</p>
              <p className="truncate text-xs text-brand-canvas/60">{email}</p>
            </div>
            <form action={logoutAdmin}>
              <Button
                type="submit"
                variant="ghost"
                className="text-brand-canvas hover:bg-white/10 hover:text-brand-canvas"
              >
                <LogOut aria-hidden />
                Sign out
              </Button>
            </form>
          </div>
        </div>
      </header>
      <main id="main-content" className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-8 sm:py-12">
        {children}
      </main>
    </div>
  );
}
