/**
 * Password policy shared by the API and the web app.
 *
 * Better Auth enforces the same rules at the HTTP boundary; keeping the pure
 * function here lets forms show the reasons before a request is made and lets
 * the policy be unit-tested without a database.
 */
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;
export const PASSWORD_HINT =
  'At least 12 characters, with uppercase, lowercase, a number and a symbol.';

const PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).{12,128}$/;

export function validatePassword(password: string): string[] {
  const problems: string[] = [];
  if (password.length < PASSWORD_MIN_LENGTH) {
    problems.push(`Use at least ${PASSWORD_MIN_LENGTH} characters.`);
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    problems.push(`Use at most ${PASSWORD_MAX_LENGTH} characters.`);
  }
  if (!/[a-z]/.test(password)) problems.push('Add a lowercase letter.');
  if (!/[A-Z]/.test(password)) problems.push('Add an uppercase letter.');
  if (!/\d/.test(password)) problems.push('Add a number.');
  if (!/[^A-Za-z\d]/.test(password)) problems.push('Add a symbol.');
  return problems;
}

export function isStrongPassword(password: string): boolean {
  return PATTERN.test(password);
}
