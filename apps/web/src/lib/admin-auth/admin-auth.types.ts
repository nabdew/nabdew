import type { AdminAuthCode, AdminFieldErrors } from '@nabdew/shared/adminAuthPolicy';

export interface AdminMfaChallengeView {
  method: 'email';
  expiresAt: string;
  destination: string;
  canResend: boolean;
  expired: boolean;
}

export type AdminClientResult =
  | { ok: true; status: 'mfa_required' | 'resent'; mfa: AdminMfaChallengeView }
  | { ok: true; status: 'authenticated' | 'signed_out' }
  | {
      ok: false;
      code: AdminAuthCode;
      message: string;
      fieldErrors?: AdminFieldErrors;
    };
