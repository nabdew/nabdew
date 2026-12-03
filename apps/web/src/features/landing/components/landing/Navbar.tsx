'use client';
import Link from 'next/link';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useSmoothScroll } from '../motion/SmoothScrollProvider';
import { MagneticButton } from '../motion/MagneticButton';
import { ArrowRight, Menu, X } from '../ui/icons';
import { NAV_LINKS } from './nav-links';


const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export function Navbar() {
  const [active, setActive] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [compact, setCompact] = useState(false);
  const [open, setOpen] = useState(false);
  const [indicator, setIndicator] = useState<{ x: number; w: number } | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const { lock, unlock } = useSmoothScroll();

  // Compact state once the hero has scrolled away.
  useEffect(() => {
    const hero = document.getElementById('top');
    if (!hero) return undefined;
    const io = new IntersectionObserver(([entry]) => setCompact(!entry.isIntersecting), { rootMargin: '-96px 0px 0px 0px', threshold: 0 });
    io.observe(hero);
    return () => io.disconnect();
  }, []);

  // Active section = the section crossing the middle band of the viewport.
  useEffect(() => {
    const sections = NAV_LINKS.map(l => document.getElementById(l.id)).filter(Boolean) as HTMLElement[];
    const visible = new Map<string, boolean>();
    const io = new IntersectionObserver(
      entries => {
        entries.forEach(e => visible.set(e.target.id, e.isIntersecting));
        const current = NAV_LINKS.find(l => visible.get(l.id));
        setActive(current ? current.id : null);
      },
      { rootMargin: '-42% 0px -52% 0px', threshold: 0 }
    );
    sections.forEach(s => io.observe(s));
    return () => io.disconnect();
  }, []);

  // Sliding pill indicator follows hover first, then the active section.
  const target = hovered ?? active;
  const measure = useCallback(() => {
    const list = listRef.current;
    if (!list || !target) return setIndicator(null);
    const link = list.querySelector<HTMLElement>(`[data-nav="${target}"]`);
    if (!link) return setIndicator(null);
    setIndicator({ x: link.offsetLeft, w: link.offsetWidth });
  }, [target]);
  useIsoLayoutEffect(measure, [measure, compact]);
  useEffect(() => {
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure]);

  // Mobile drawer: scroll lock, inert page, Escape to close, focus management.
  useEffect(() => {
    if (!open) return undefined;
    lock();
    const main = document.getElementById('main');
    const footer = document.querySelector('footer');
    main?.setAttribute('inert', '');
    footer?.setAttribute('inert', '');
    const first = headerRef.current?.querySelector<HTMLElement>('.drawer a');
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        toggleRef.current?.focus();
      }
      if (e.key === 'Tab' && headerRef.current) {
        const items = Array.from(headerRef.current.querySelectorAll<HTMLElement>('.drawer a, .drawer button, .nav-toggle')).filter(el => el.offsetParent !== null);
        if (!items.length) return;
        const firstItem = items[0];
        const lastItem = items[items.length - 1];
        if (e.shiftKey && document.activeElement === firstItem) {
          e.preventDefault();
          lastItem.focus();
        } else if (!e.shiftKey && document.activeElement === lastItem) {
          e.preventDefault();
          firstItem.focus();
        }
      }
    };
    const onResize = () => window.innerWidth >= 1024 && setOpen(false);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      unlock();
      main?.removeAttribute('inert');
      footer?.removeAttribute('inert');
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [open, lock, unlock]);

  return (
    <header ref={headerRef} className={`nav ${compact ? 'nav--compact' : ''} ${open ? 'nav--open' : ''}`}>
      <div className="nav-bar">
        <a href="#top" className="nav-logo" aria-label="Nabdew — back to top">
          <img src="/brand/logo-on-dark.svg" alt="" width={120} height={25} className="logo logo--dark" />
          <img src="/brand/logo-primary.svg" alt="" width={120} height={25} className="logo logo--light" />
        </a>
        <nav aria-label="Main" className="nav-links">
          <span
            className="nav-indicator"
            aria-hidden="true"
            style={{ '--x': `${indicator?.x ?? 0}px`, '--w': `${indicator?.w ?? 0}px`, opacity: indicator ? 1 : 0 } as CSSProperties}
          />
          <ul ref={listRef} onMouseLeave={() => setHovered(null)}>
            {NAV_LINKS.map(link => (
              <li key={link.id}>
                <a
                  href={`#${link.id}`}
                  data-nav={link.id}
                  aria-current={active === link.id ? 'location' : undefined}
                  onMouseEnter={() => setHovered(link.id)}
                  onFocus={() => setHovered(link.id)}
                  onBlur={() => setHovered(null)}
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="nav-cta">
          <Link href="/login" className="nav-signin">
            Sign in
          </Link>
          <MagneticButton strength={5} padding={50}>
            <Link href="/register" className="btn btn--lime btn--sm">
              Create your store <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </MagneticButton>
        </div>
        <button
          ref={toggleRef}
          type="button"
          className="nav-toggle"
          aria-expanded={open}
          aria-controls="mobile-drawer"
          aria-label={open ? 'Close menu' : 'Open menu'}
          onClick={() => setOpen(o => !o)}
        >
          {open ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
        </button>
      </div>
      <div id="mobile-drawer" className="drawer" aria-hidden={!open} inert={!open}>
        <nav aria-label="Mobile">
          <ol>
            {NAV_LINKS.map((link, i) => (
              <li key={link.id} style={{ '--i': i } as CSSProperties}>
                <a href={`#${link.id}`} onClick={() => setOpen(false)}>
                  <span className="drawer-num">0{i + 1}</span>
                  {link.label}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <div className="drawer-foot" style={{ '--i': NAV_LINKS.length } as CSSProperties}>
          <Link href="/register" className="btn btn--lime" onClick={() => setOpen(false)}>
            Create your store <ArrowRight size={16} aria-hidden="true" />
          </Link>
          <Link href="/login" className="drawer-signin" onClick={() => setOpen(false)}>
            Sign in
          </Link>
          <p lang="ar-TN" dir="rtl" className="arabic">
            يلا نبداو
          </p>
        </div>
      </div>
    </header>
  );
}
