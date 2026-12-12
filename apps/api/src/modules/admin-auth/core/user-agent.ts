/**
 * Coarse, display-only description of a stored User-Agent header. Nothing here
 * is used for a security decision. Unknown values stay null rather than being
 * guessed, so the UI never shows fabricated device details.
 */
export interface DeviceDescription {
  device: 'Desktop' | 'Mobile' | 'Tablet' | null;
  browser: string | null;
  operatingSystem: string | null;
}

export function describeUserAgent(userAgent: string | null | undefined): DeviceDescription {
  const ua = userAgent?.trim() ?? '';
  if (!ua) return { device: null, browser: null, operatingSystem: null };

  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\/|Opera/.test(ua)
      ? 'Opera'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Chrome\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua) && /Version\//.test(ua)
            ? 'Safari'
            : null;

  const operatingSystem = /Windows NT/.test(ua)
    ? 'Windows'
    : /Android/.test(ua)
      ? 'Android'
      : /iPhone|iPad/.test(ua)
        ? 'iOS'
        : /Mac OS X/.test(ua)
          ? 'macOS'
          : /CrOS/.test(ua)
            ? 'ChromeOS'
            : /Linux/.test(ua)
              ? 'Linux'
              : null;

  const device = /iPad|Tablet/.test(ua)
    ? 'Tablet'
    : /Mobile|iPhone/.test(ua)
      ? 'Mobile'
      : browser || operatingSystem
        ? 'Desktop'
        : null;

  return { device, browser, operatingSystem };
}

/** The unspecified address is not a client address; show it as absent. */
export function presentableIp(value: string | null | undefined): string | null {
  const text = value?.trim();
  if (!text) return null;
  const normalized = text.toLowerCase().replace(/^::ffff:/, '');
  if (normalized === '::' || normalized === '0.0.0.0') return null;
  return normalized;
}
