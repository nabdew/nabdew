'use client';
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { useDeviceCapabilities } from '../../hooks/useDeviceCapabilities';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { SceneFallback } from './SceneFallback';

// Three.js is browser-only and heavy: load it on demand, never during SSR.
const HeroScene = dynamic(() => import('./HeroScene'), { ssr: false, loading: () => null });

/**
 * Chooses between the WebGL sculpture and the CSS fallback. The fallback is always painted first,
 * the canvas fades in over it once its first frame is ready, and WebGL is skipped entirely on
 * low-tier hardware, data-saver connections and browsers without WebGL.
 */
export function BrandScene({ variant = 'hero', progressRef }: { variant?: 'hero' | 'closing'; progressRef?: MutableRefObject<number> }) {
  const caps = useDeviceCapabilities();
  const reduced = useReducedMotion();
  // Mobile/tablet get the lightweight CSS composition: the sculpture would sit behind the copy on narrow screens.
  const wide = useMediaQuery('(min-width: 1024px)');
  const [ready, setReady] = useState(false);
  const [armed, setArmed] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);

  // Hero: wait for an idle moment after hydration. Closing: wait until it nears the viewport.
  useEffect(() => {
    if (!caps.ready) return undefined;
    if (variant === 'hero') {
      const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
      if (w.requestIdleCallback) {
        const id = w.requestIdleCallback(() => setArmed(true), { timeout: 1200 });
        return () => w.cancelIdleCallback?.(id);
      }
      const t = window.setTimeout(() => setArmed(true), 400);
      return () => window.clearTimeout(t);
    }
    const el = hostRef.current;
    if (!el) return undefined;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setArmed(true), { rootMargin: '400px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [caps.ready, variant]);

  const useWebGL = wide && caps.ready && caps.webgl && caps.tier !== 'low';

  return (
    <div ref={hostRef} className={`brand-scene brand-scene--${variant} ${ready ? 'is-ready' : ''}`} aria-hidden="true">
      <SceneFallback variant={variant} />
      {useWebGL && armed && (
        <HeroScene variant={variant} tier={caps.tier} maxDpr={caps.maxDpr} reduced={reduced} progressRef={progressRef} onReady={() => setReady(true)} />
      )}
    </div>
  );
}
