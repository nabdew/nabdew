/**
 * Nabdew design tokens — mirrors public/brand/brand-tokens.json (the brand book source of truth).
 * CSS custom properties in app/globals.css use the same values.
 */
export const colors = {
  green: '#123D32',
  lime: '#D5F45B',
  canvas: '#F7F8F0',
  ink: '#142821',
  sage: '#DDE9DD',
  terracotta: '#C96A47',
  white: '#FFFFFF',
  muted: '#4D665B',
  border: '#CDD9D0',
  success: '#166344',
  warning: '#805000',
  danger: '#9F2D25',
  info: '#2455A2'
} as const;

export const brand = {
  name: 'Nabdew',
  domain: 'nabdew.com',
  slogan: 'Great things start small.',
  arabic: 'يلا نبداو',
  meaning: 'نبداو — Let’s begin.'
} as const;

export type BrandColor = keyof typeof colors;
