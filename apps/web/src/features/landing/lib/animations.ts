/**
 * Shared motion language. Every GSAP tween on the page pulls its timing and easing from here,
 * so small interactions, component transitions, section reveals and cinematic moments stay consistent.
 */
export const duration = {
  /** Small interactions: 150–250ms */
  micro: 0.2,
  /** Component transitions: 300–500ms */
  component: 0.42,
  /** Section reveals: 600–900ms */
  section: 0.8,
  /** Cinematic transitions: 800–1200ms */
  cinematic: 1.1
} as const;

export const ease = {
  /** Default deceleration for reveals */
  out: 'power3.out',
  /** Expressive deceleration for hero / cinematic entrances */
  expo: 'expo.out',
  /** Symmetric for state swaps and scrubbed segments */
  inOut: 'power2.inOut',
  /** Ambient floating */
  float: 'sine.inOut',
  /** Linear for scrubbed timelines driven directly by scroll */
  none: 'none'
} as const;

/** CSS equivalents (used in globals.css via custom properties). */
export const cssEase = {
  out: 'cubic-bezier(.22,1,.36,1)',
  inOut: 'cubic-bezier(.65,0,.35,1)'
} as const;

export const stagger = { tight: 0.04, base: 0.08, loose: 0.14 } as const;

/** Breakpoint queries shared between CSS (kept in sync manually) and gsap.matchMedia. */
export const mq = {
  desktopMotion: '(min-width: 1024px) and (prefers-reduced-motion: no-preference)',
  mobileMotion: '(max-width: 1023px) and (prefers-reduced-motion: no-preference)',
  motion: '(prefers-reduced-motion: no-preference)',
  reduced: '(prefers-reduced-motion: reduce)',
  finePointer: '(hover: hover) and (pointer: fine)'
} as const;
