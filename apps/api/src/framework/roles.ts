export const ROLES = ['user', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const ACCOUNT_STATUSES = ['active', 'inactive', 'all'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];
