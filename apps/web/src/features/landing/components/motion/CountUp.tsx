'use client';
import { useEffect, useRef } from 'react';
import { gsap } from '../../lib/gsap';
import { duration as dur, ease } from '../../lib/animations';

/**
 * Animated number. The prop API follows React Bits "Count Up" (to / from / duration / separator),
 * but it is driven by GSAP: the official component depends on motion/react, and adding a second
 * animation engine alongside GSAP would duplicate the motion system.
 * Server-renders the final value, so it is correct without JavaScript and for reduced motion.
 */
export function CountUp({
  to,
  from,
  duration = dur.component * 2,
  decimals = 0,
  separator = ' ',
  suffix = '',
  className = ''
}: {
  to: number;
  from?: number;
  duration?: number;
  decimals?: number;
  separator?: string;
  suffix?: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef<number | null>(from ?? null);

  const format = (n: number) => {
    const [int, dec] = n.toFixed(decimals).split('.');
    return int.replace(/\B(?=(\d{3})+(?!\d))/g, separator) + (dec ? `,${dec}` : '') + suffix;
  };

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const start = last.current ?? to;
    last.current = to;
    if (start === to || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.textContent = format(to);
      return undefined;
    }
    const proxy = { v: start };
    const tween = gsap.to(proxy, { v: to, duration, ease: ease.out, onUpdate: () => void (el.textContent = format(proxy.v)) });
    return () => void tween.kill();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [to]);

  return (
    <span ref={ref} className={`count-up ${className}`.trim()}>
      {format(to)}
    </span>
  );
}
