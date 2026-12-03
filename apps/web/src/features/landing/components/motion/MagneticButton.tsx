'use client';
import type { ReactNode } from 'react';
import Magnet from '../react-bits/Magnet';

/**
 * Nabdew-tuned wrapper around React Bits <Magnet>. The library already ignores touch pointers and
 * honours prefers-reduced-motion; we only constrain the travel so buttons stay legible.
 */
export function MagneticButton({ children, strength = 4, padding = 70, className = '' }: { children: ReactNode; strength?: number; padding?: number; className?: string }) {
  return (
    <Magnet
      padding={padding}
      magnetStrength={strength}
      maxOffset={14}
      scale={1.03}
      spring={{ stiffness: 220, damping: 20, mass: 1 }}
      wrapperClassName={`magnetic ${className}`.trim()}
    >
      {children}
    </Magnet>
  );
}
