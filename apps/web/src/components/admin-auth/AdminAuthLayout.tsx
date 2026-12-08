import { AdminAuthBranding } from './AdminAuthBranding';

export const adminAuthCard =
  'rounded-2xl border border-border bg-card p-6 shadow-[0_1px_2px_rgba(18,61,50,0.04),0_24px_60px_-36px_rgba(18,61,50,0.35)] sm:p-8';

export function AdminAuthLayout({ children }: { children: React.ReactNode }) {
  const year = new Date().getFullYear();
  return (
    <div className="relative flex min-h-screen flex-col bg-background lg:flex-row">
      <a
        href="#main-content"
        className="sr-only fixed top-4 left-4 z-50 rounded-md bg-brand-lime px-4 py-2 font-medium text-brand-green focus:not-sr-only"
      >
        Skip to main content
      </a>
      <AdminAuthBranding />
      <main
        id="main-content"
        className="flex flex-1 items-center justify-center px-5 py-10 sm:px-8"
      >
        <div className="w-full max-w-md">
          {children}
          <p className="mt-8 text-center text-xs text-muted-foreground">
            © {year} Nabdew. All rights reserved.
          </p>
        </div>
      </main>
    </div>
  );
}
