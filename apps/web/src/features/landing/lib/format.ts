/**
 * Deterministic Tunisian-dinar formatting (identical on server and client, so no hydration drift
 * between Node ICU and browser Intl data). Tunisian convention: 3 decimals (millimes), comma
 * decimal separator, space thousands separator, "DT" suffix.
 */
const group = (int: string) => int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

export function formatTND(value: number): string {
  const safe = Number.isFinite(value) ? Math.max(0, value) : 0;
  const [int, dec] = safe.toFixed(3).split('.');
  return `${group(int)},${dec} DT`;
}

/** Whole-dinar format for dashboards and charts: "1 240 DT". */
export function formatTNDShort(value: number): string {
  const safe = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  return `${group(String(safe))} DT`;
}

export function slugify(input: string, fallback = 'my-store'): string {
  const slug = input
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || fallback;
}

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
