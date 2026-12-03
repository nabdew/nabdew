'use client';
import { useRef, type ElementType, type ReactNode, type HTMLAttributes } from 'react';
import { gsap, useGSAP } from '../../lib/gsap';
import { duration, ease, mq } from '../../lib/animations';

type RevealProps = HTMLAttributes<HTMLElement> & {
  as?: ElementType;
  children: ReactNode;
  /** Animate direct children (or [data-reveal-item]) one after another. */
  stagger?: number;
  y?: number;
  delay?: number;
};

/**
 * Section-level reveal on the shared motion system. Content is fully visible without JavaScript and
 * for reduced motion; GSAP only adds the "from" state once it runs, and only for elements that are
 * still below the fold, so nothing already on screen ever blinks.
 */
export function Reveal({ as: Tag = 'div', children, stagger = 0, y = 34, delay = 0, ...rest }: RevealProps) {
  const ref = useRef<HTMLElement>(null);
  useGSAP(
    () => {
      const el = ref.current;
      if (!el) return;
      const mm = gsap.matchMedia();
      mm.add(mq.motion, () => {
        if (el.getBoundingClientRect().top < window.innerHeight * 0.94) return;
        const explicit = el.querySelectorAll<HTMLElement>('[data-reveal-item]');
        const targets = stagger ? (explicit.length ? Array.from(explicit) : Array.from(el.children)) : [el];
        // Opacity only (never visibility:hidden): hidden-but-unrevealed links and buttons must stay
        // keyboard-focusable; focusing one scrolls it into view, which plays the reveal.
        gsap.from(targets, {
          y,
          opacity: 0,
          duration: duration.section,
          ease: ease.out,
          delay,
          stagger: stagger || 0,
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: el, start: 'top 94%', once: true }
        });
      });
      return () => mm.revert();
    },
    { scope: ref }
  );
  return (
    <Tag ref={ref} {...rest}>
      {children}
    </Tag>
  );
}

