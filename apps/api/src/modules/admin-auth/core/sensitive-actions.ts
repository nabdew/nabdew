/**
 * Central registry of operations that need a fresh proof of identity.
 *
 * Every entry is enforced on the server by `@RequiresReauth(action)` (see
 * admin-reauth.guard.ts). A grant obtained for one action — and, where
 * `resourceBound`, for one resource id — authorizes exactly one execution of
 * that action on that resource and nothing else.
 *
 * Adding a sensitive endpoint = add an entry here + decorate the route.
 */
export const SENSITIVE_ACTIONS = {
  /** Sign out another of my sessions (bound to the target session id). */
  'sessions.revoke': { resourceBound: true, description: 'Sign out another session' },
  /** Sign out all my other sessions. */
  'sessions.revoke_others': { resourceBound: false, description: 'Sign out all other sessions' },
  /** Activate or deactivate a merchant account (bound to the merchant user id). */
  'users.set_status': { resourceBound: true, description: 'Change a merchant account status' },
  // Reserved for admin self-service security endpoints. They are CLI-only today
  // (scripts/admin.ts); any HTTP version must use these actions.
  'admin.mfa.change': { resourceBound: false, description: 'Change MFA configuration' },
  'admin.credentials.change': { resourceBound: false, description: 'Change password' },
  'admins.manage': { resourceBound: true, description: 'Change another administrator' }
} as const satisfies Record<string, { resourceBound: boolean; description: string }>;

export type SensitiveAction = keyof typeof SENSITIVE_ACTIONS;
export const SENSITIVE_ACTION_NAMES = Object.keys(SENSITIVE_ACTIONS) as SensitiveAction[];

export function isSensitiveAction(value: unknown): value is SensitiveAction {
  return (
    typeof value === 'string' && Object.prototype.hasOwnProperty.call(SENSITIVE_ACTIONS, value)
  );
}

export type ReauthFactor = 'password' | 'totp';

export interface ReauthPolicy {
  /** Factors every reauthentication must present. TOTP is always included. */
  factors: ReauthFactor[];
  /** How long a reauthentication challenge may be answered. */
  challengeTtlMs: number;
  /** How long a verified grant stays usable (single use). */
  grantTtlMs: number;
  maxAttempts: number;
}

/** Parse `ADMIN_REAUTH_FACTORS`; TOTP (the mandatory MFA factor) can never be dropped. */
export function parseReauthFactors(value: string | undefined): ReauthFactor[] {
  const requested = (value ?? 'password,totp')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  for (const factor of requested) {
    if (factor !== 'password' && factor !== 'totp') {
      throw new Error(`ADMIN_REAUTH_FACTORS: unknown factor "${factor}" (use password,totp)`);
    }
  }
  const factors = new Set<ReauthFactor>(requested as ReauthFactor[]);
  factors.add('totp');
  return (['password', 'totp'] as const).filter((factor) => factors.has(factor));
}
