'use client';
import { useMediaQuery } from './useMediaQuery';

/** True when the visitor asked the OS for reduced motion. Defaults to false on the server. */
export function useReducedMotion(): boolean {
  return useMediaQuery('(prefers-reduced-motion: reduce)');
}
