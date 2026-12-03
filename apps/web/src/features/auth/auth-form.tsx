import Link from 'next/link';
import { ShieldCheck, Sparkles, Users } from 'lucide-react';
import { Logo } from '@/components/brand/logo';
import { ActionForm } from '@/components/shared/action-form';
import { TextField } from '@/components/shared/form-field';
import { FieldGroup } from '@/components/ui/field';
import { Badge } from '@/components/ui/badge';
import { login, register, forgotPassword, resetPassword, resendVerification } from './actions';

const forms = {
  login: {
    title: 'Welcome back',
    description: 'Sign in to pick up where you left off.',
    submit: 'Sign in',
    action: login
  },
  register: {
    title: 'Create your account',
    description: 'One calm place for your account, profile and team.',
    submit: 'Create account',
    action: register
  },
  forgot: {
    title: 'Forgot your password?',
    description: 'We will email you a link to choose a new one.',
    submit: 'Send reset link',
    action: forgotPassword
  },
  reset: {
    title: 'Set a new password',
    description: 'Choose a strong password you have not used before.',
    submit: 'Reset password',
    action: resetPassword
  },
  verify: {
    title: 'Verify your email',
    description: 'Open the link in your inbox, or request a fresh one.',
    submit: 'Resend verification',
    action: resendVerification
  }
};

export function AuthForm({
  mode,
  token,
  verified
}: {
  mode: keyof typeof forms;
  token?: string;
  verified?: boolean;
}) {
  const config = forms[mode];

  return (
    <div className="relative flex min-h-screen flex-col bg-background lg:flex-row">
      <a
        href="#main-content"
        className="sr-only fixed top-4 left-4 z-50 rounded-md bg-brand-lime px-4 py-2 font-medium text-brand-green focus:not-sr-only"
      >
        Skip to main content
      </a>

      <aside className="aurora relative hidden w-[46%] flex-col justify-between overflow-hidden border-r border-brand-green/40 p-14 text-brand-canvas lg:flex">
        <div aria-hidden className="surface-grid pointer-events-none absolute inset-0 opacity-[0.08]" />
        <Logo href="/" className="relative [--logo-star:var(--brand-lime)]" />
        <div className="relative max-w-md animate-rise">
          <Badge className="mb-6 gap-1.5 border-brand-lime/30 bg-brand-lime/10 text-brand-lime">
            <Sparkles className="size-3.5" />
            Nabdew workspace
          </Badge>
          <h1 className="text-5xl leading-[1.05] font-semibold tracking-tight text-brand-canvas">
            Great things
            <br />
            <span className="text-brand-lime">start small.</span>
          </h1>
          <p className="mt-6 max-w-sm text-lg leading-8 text-brand-canvas/70">
            Turn your passion into a business. Your account, your profile and your people — in one
            calm place.
          </p>

          <div className="mt-10 grid gap-3">
            {[
              {
                icon: ShieldCheck,
                title: 'Verified identity',
                copy: 'Email verification and role-aware access by default.'
              },
              {
                icon: Users,
                title: 'Admin controls',
                copy: 'Search, promote and deactivate accounts from one table.'
              },
              {
                icon: Sparkles,
                title: 'Quietly polished',
                copy: 'A warm, focused interface with room to breathe.'
              }
            ].map(({ icon: Icon, title, copy }) => (
              <div
                key={title}
                className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm"
              >
                <span className="mt-0.5 rounded-lg bg-brand-lime/15 p-2 text-brand-lime">
                  <Icon className="size-4" />
                </span>
                <div>
                  <p className="text-sm font-medium text-brand-canvas">{title}</p>
                  <p className="mt-0.5 text-sm text-brand-canvas/60">{copy}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
        <p className="relative flex items-center gap-3 text-sm text-brand-canvas/60">
          <span lang="ar-TN" dir="rtl" className="font-arabic text-base text-brand-lime">
            يلا نبداو
          </span>
          <span aria-hidden>·</span>
          <span>Let&rsquo;s begin.</span>
        </p>
      </aside>

      <main
        id="main-content"
        className="flex flex-1 items-center justify-center px-5 py-12 sm:px-8"
      >
        <div className="w-full max-w-md">
          <Logo href="/" className="mb-10 [--logo-star:var(--brand-green)] lg:hidden" />

          <div className="rounded-2xl border border-border bg-card p-6 shadow-[0_1px_2px_rgba(18,61,50,0.04),0_24px_60px_-36px_rgba(18,61,50,0.35)] sm:p-8">
            <h2 className="text-3xl font-semibold tracking-tight">
              {verified ? 'Email verified' : config.title}
            </h2>
            <p className="mt-3 mb-8 text-muted-foreground">
              {verified ? 'Your account is ready. Sign in to continue.' : config.description}
            </p>

            {verified ? (
              <Link
                href="/login"
                className="inline-flex h-10 items-center rounded-lg bg-brand-lime px-4 text-sm font-medium text-brand-green"
              >
                Sign in
              </Link>
            ) : (
              <ActionForm
                action={config.action}
                submit={config.submit}
                successHref={mode === 'reset' ? '/login' : undefined}
              >
                <FieldGroup>
                  {mode === 'register' && (
                    <TextField
                      label="Name"
                      name="name"
                      autoComplete="name"
                      placeholder="Ada Lovelace"
                      required
                      maxLength={80}
                    />
                  )}
                  {mode !== 'reset' && (
                    <TextField
                      label="Email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      placeholder="you@company.com"
                      required
                      maxLength={254}
                    />
                  )}
                  {['login', 'register', 'reset'].includes(mode) && (
                    <TextField
                      label="Password"
                      name="password"
                      type="password"
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      placeholder={mode === 'login' ? '••••••••••••' : '12+ characters'}
                      required
                      minLength={mode === 'login' ? 1 : 12}
                      maxLength={128}
                      description={
                        mode === 'login'
                          ? undefined
                          : '12+ characters with uppercase, lowercase, a number and a symbol.'
                      }
                    />
                  )}
                  {mode === 'reset' && (
                    <>
                      <TextField
                        label="Confirm password"
                        name="confirmation"
                        type="password"
                        autoComplete="new-password"
                        required
                        minLength={12}
                        maxLength={128}
                      />
                      <input type="hidden" name="token" value={token || ''} />
                    </>
                  )}
                </FieldGroup>
              </ActionForm>
            )}

            <div className="mt-7 flex flex-wrap gap-x-5 gap-y-3 text-sm text-muted-foreground">
              {mode === 'login' ? (
                <>
                  <Link href="/forgot-password" className="hover:text-brand-green">
                    Forgot password?
                  </Link>
                  <Link href="/register" className="hover:text-brand-green">
                    Create an account
                  </Link>
                  <Link href="/verify-email" className="hover:text-brand-green">
                    Verify email
                  </Link>
                </>
              ) : (
                <Link href="/login" className="hover:text-brand-green">
                  Back to sign in
                </Link>
              )}
            </div>
          </div>

          <p className="mt-6 text-center text-xs text-muted-foreground">
            <Link href="/" className="underline-offset-4 hover:text-foreground hover:underline">
              ← Back to nabdew.com
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
