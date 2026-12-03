'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import Lenis from 'lenis';
import { gsap, ScrollTrigger } from '../../lib/gsap';
import { useReducedMotion } from '../../hooks/useReducedMotion';

type ScrollTarget = string | HTMLElement | number;

interface SmoothScrollApi {
  scrollTo: (target: ScrollTarget, options?: { offset?: number; immediate?: boolean; focus?: boolean }) => void;
  lock: () => void;
  unlock: () => void;
}

const NAV_OFFSET = -88;

const SmoothScrollContext = createContext<SmoothScrollApi>({
  scrollTo: () => {},
  lock: () => {},
  unlock: () => {}
});

export const useSmoothScroll = () => useContext(SmoothScrollContext);

function resolve(target: ScrollTarget): HTMLElement | number | null {
  if (typeof target === 'number') return target;
  if (typeof target === 'string') return document.querySelector<HTMLElement>(target);
  return target;
}

/**
 * Lenis smooth scrolling, driven by GSAP's ticker (one shared rAF loop) and wired into ScrollTrigger.
 * Disabled entirely for prefers-reduced-motion; native scrolling (with CSS scroll-padding) takes over.
 * Also routes every same-page anchor link through the scroller so keyboard and pointer navigation
 * behave the same, and moves focus to the destination section for assistive technology.
 */
export function SmoothScrollProvider({ children }: { children: ReactNode }) {
  const lenisRef = useRef<Lenis | null>(null);
  const lockCount = useRef(0);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced) return undefined;
    const lenis = new Lenis({ autoRaf: false, lerp: 0.11, smoothWheel: true, wheelMultiplier: 0.95 });
    lenisRef.current = lenis;
    lenis.on('scroll', ScrollTrigger.update);
    const tick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    if (lockCount.current > 0) lenis.stop();
    return () => {
      gsap.ticker.remove(tick);
      gsap.ticker.lagSmoothing(500, 33);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, [reduced]);

  // Re-measure triggers once web fonts and late images have settled (prevents offset drift).
  useEffect(() => {
    let cancelled = false;
    const refresh = () => !cancelled && ScrollTrigger.refresh();
    document.fonts?.ready.then(refresh).catch(() => {});
    window.addEventListener('load', refresh, { once: true });
    return () => {
      cancelled = true;
      window.removeEventListener('load', refresh);
    };
  }, []);

  const scrollTo = useCallback<SmoothScrollApi['scrollTo']>((target, options = {}) => {
    const el = resolve(target);
    if (el === null) return;
    const offset = options.offset ?? NAV_OFFSET;
    const lenis = lenisRef.current;
    const focus = () => {
      if (options.focus === false || typeof el === 'number') return;
      // Don't steal focus from a control the destination already focused (e.g. the demo's name field).
      if (el.contains(document.activeElement) && document.activeElement !== el) return;
      if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
      el.focus({ preventScroll: true });
    };
    if (lenis) {
      lenis.scrollTo(el, { offset, immediate: options.immediate, duration: 1.15, onComplete: focus });
    } else {
      const top = typeof el === 'number' ? el : el.getBoundingClientRect().top + window.scrollY + offset;
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches && !options.immediate;
      window.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' });
      focus();
    }
  }, []);

  const lock = useCallback(() => {
    lockCount.current += 1;
    lenisRef.current?.stop();
    document.documentElement.classList.add('is-scroll-locked');
  }, []);

  const unlock = useCallback(() => {
    lockCount.current = Math.max(0, lockCount.current - 1);
    if (lockCount.current === 0) {
      lenisRef.current?.start();
      document.documentElement.classList.remove('is-scroll-locked');
    }
  }, []);

  // Same-page anchors → smooth scroller.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.('a[href^="#"]') as HTMLAnchorElement | null;
      if (!link) return;
      const hash = link.getAttribute('href') ?? '';
      if (hash === '#' || hash === '#top') {
        event.preventDefault();
        scrollTo(0);
        history.replaceState(null, '', location.pathname + location.search);
        return;
      }
      const target = document.getElementById(decodeURIComponent(hash.slice(1)));
      if (!target) return;
      event.preventDefault();
      scrollTo(target);
      history.replaceState(null, '', hash);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [scrollTo]);

  const api = useMemo(() => ({ scrollTo, lock, unlock }), [scrollTo, lock, unlock]);
  return <SmoothScrollContext.Provider value={api}>{children}</SmoothScrollContext.Provider>;
}
