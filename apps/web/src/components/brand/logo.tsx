import Link from 'next/link';
import { cn } from '@/lib/utils';

/**
 * Nabdew mark: the arch and launch star from the brand book. The arch inherits the
 * surrounding text colour, so the same SVG works on canvas and on the green shell.
 * Set `--logo-star` on a container to switch the star to Launch Lime.
 */
export function LogoMark({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={(size * 84) / 64}
      height={size}
      viewBox="0 0 84 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M8 56V33C8 18 18 8 32 8C46 8 56 18 56 32V56H42V32C42 26 38 22 32 22C26 22 22 26 22 32V56Z"
        fill="currentColor"
      />
      <path
        d="M65 1L68 9L76 12L68 15L65 23L62 15L54 12L62 9Z"
        fill="var(--logo-star, currentColor)"
      />
    </svg>
  );
}

export function Logo({
  href = '/',
  small = false,
  className
}: {
  href?: string;
  small?: boolean;
  className?: string;
}) {
  return (
    <Link
      href={href}
      aria-label="Nabdew home"
      className={cn(
        'inline-flex items-center gap-2.5 font-heading font-extrabold tracking-[-0.04em] whitespace-nowrap',
        small ? 'text-lg' : 'text-2xl',
        className
      )}
    >
      <LogoMark size={small ? 26 : 32} />
      <span>Nabdew</span>
    </Link>
  );
}
