export function text(form: FormData, key: string, max = 500): string {
  const value = form.get(key);
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new Error(`Enter a valid ${key.replaceAll('_', ' ')}.`);
  }
  return value.trim();
}

export function optionalText(form: FormData, key: string, max = 2000): string | undefined {
  const value = form.get(key);
  if (value == null || value === '') return undefined;
  if (typeof value !== 'string' || value.length > max) throw new Error(`Invalid ${key}.`);
  return value.trim() || undefined;
}

export function choice(form: FormData, key: string, allowed: readonly string[]): string {
  const value = text(form, key);
  if (!allowed.includes(value)) throw new Error(`Invalid ${key}.`);
  return value;
}
