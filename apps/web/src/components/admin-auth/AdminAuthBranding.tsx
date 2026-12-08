import { ShieldCheck } from 'lucide-react';
import { Logo, LogoMark } from '@/components/brand/logo';

export function AdminAuthBranding() {
  return (
    <>
      <aside className="aurora relative hidden w-[46%] flex-col justify-between overflow-hidden border-r border-brand-green/40 p-14 text-brand-canvas lg:flex">
        <div
          aria-hidden
          className="surface-grid pointer-events-none absolute inset-0 opacity-[0.08]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 -left-16 size-80 rounded-full bg-brand-lime/10 blur-3xl motion-safe:animate-admin-float"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute right-[-10%] bottom-[-15%] size-[28rem] rounded-full border border-brand-lime/15"
        />
        <Logo
          href="/admin/login"
          className="relative text-brand-canvas [--logo-star:var(--brand-lime)]"
        />
        <div className="relative max-w-md motion-safe:animate-rise">
          <p className="mb-6 inline-flex items-center gap-2 rounded-full border border-brand-lime/30 bg-brand-lime/10 px-3 py-1 text-xs font-medium tracking-wide text-brand-lime">
            <ShieldCheck className="size-3.5" aria-hidden />
            Secure administrative access
          </p>
          <h1 className="text-5xl leading-[1.05] font-semibold tracking-tight text-balance text-brand-canvas">
            Your platform.
            <br />
            <span className="text-brand-lime">Your control.</span>
          </h1>
          <p className="mt-6 max-w-sm text-lg leading-8 text-brand-canvas/70">
            The Nabdew administration workspace for merchant accounts, subscriptions, orders, and
            day-to-day platform operations.
          </p>
          <LogoMark
            size={120}
            className="mt-12 text-brand-lime/25 [--logo-star:var(--brand-lime)]"
          />
        </div>
        <p className="relative text-sm text-brand-canvas/55">Privileged access · MFA required</p>
      </aside>

      <div className="border-b border-border bg-brand-green px-5 py-6 text-brand-canvas lg:hidden">
        <Logo href="/admin/login" className="text-brand-canvas [--logo-star:var(--brand-lime)]" />
        <h1 className="mt-5 text-3xl font-semibold tracking-tight text-balance">
          Your platform. <span className="text-brand-lime">Your control.</span>
        </h1>
        <p className="mt-2 max-w-md text-sm leading-6 text-brand-canvas/70">
          The administration workspace for merchant accounts and platform operations.
        </p>
        <p className="mt-4 inline-flex items-center gap-2 text-xs font-medium text-brand-lime">
          <ShieldCheck className="size-3.5" aria-hidden />
          Secure administrative access
        </p>
      </div>
    </>
  );
}
