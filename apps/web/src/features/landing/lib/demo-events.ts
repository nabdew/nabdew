/**
 * Merchant onboarding is not live yet, so every "Create your store" CTA leads into the clearly
 * labelled live demo. This tiny event bridge lets any CTA open the playground on a given tab.
 */
export type PlaygroundTab = 'builder' | 'products' | 'orders' | 'deliveries' | 'analytics';

export const START_DEMO_EVENT = 'nabdew:start-demo';

export interface DemoThemeOverride {
  name: string;
  bg: string;
  surface: string;
  ink: string;
  accent: string;
  accentInk: string;
  radius: number;
  display: 'sans' | 'serif';
}

export interface StartDemoDetail {
  tab: PlaygroundTab;
  source: string;
  /** Optional look to apply (e.g. "Use this look" from the storefront showcase). */
  theme?: DemoThemeOverride;
}

export function startDemo(tab: PlaygroundTab = 'builder', source = 'cta', theme?: DemoThemeOverride) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<StartDemoDetail>(START_DEMO_EVENT, { detail: { tab, source, theme } }));
}
