'use client';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { gsap, useGSAP } from '../../lib/gsap';
import { duration, ease } from '../../lib/animations';
import { SHOWCASE_STORES, type ShowcaseStore } from '../../lib/demo-data';
import { startDemo } from '../../lib/demo-events';
import { formatTND } from '../../lib/format';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useSmoothScroll } from '../motion/SmoothScrollProvider';
import { Reveal } from '../motion/Reveal';
import TiltedCard, { TiltedCardLayer } from '../react-bits/TiltedCard';
import { Storefront } from '../ui/mocks';
import { ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, MapPin, Palette, X } from '../ui/icons';

function StoreFace({ store }: { store: ShowcaseStore }) {
  return (
    <div className="store-face" style={{ '--face-bg': store.theme.bg } as CSSProperties}>
      <Storefront name={store.name} products={store.products} theme={store.theme} heroLine={store.heroLine} compact checkout={false} categories={['All', 'New', 'Gifts']} />
    </div>
  );
}

function StoreLabel({ store, index }: { store: ShowcaseStore; index: number }) {
  return (
    <div className="store-label">
      <span className="store-index">{String(index + 1).padStart(2, '0')}</span>
      <div>
        <b>{store.name}</b>
        <small>
          {store.category} · {store.city}
        </small>
      </div>
      <span className="store-open" aria-hidden="true">
        <ArrowUpRight size={16} />
      </span>
    </div>
  );
}

export function StoreShowcase() {
  const trackRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const direction = useRef(1);
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const finePointer = useMediaQuery('(hover: hover) and (pointer: fine)');
  const { lock, unlock, scrollTo } = useSmoothScroll();

  /* ---------- horizontal track: scroll position → counter ---------- */
  const cardStep = () => {
    const track = trackRef.current;
    const card = track?.querySelector<HTMLElement>('.store-slide');
    if (!track || !card) return 320;
    const gap = parseFloat(getComputedStyle(track).columnGap || '24') || 24;
    return card.offsetWidth + gap;
  };

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return undefined;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const max = track.scrollWidth - track.clientWidth;
        const i = max - track.scrollLeft < 4 ? SHOWCASE_STORES.length - 1 : Math.round(track.scrollLeft / cardStep());
        setIndex(Math.max(0, Math.min(SHOWCASE_STORES.length - 1, i)));
      });
    };
    track.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      track.removeEventListener('scroll', onScroll);
    };
  }, []);

  const go = (delta: number) => {
    const track = trackRef.current;
    if (!track) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    track.scrollBy({ left: delta * cardStep(), behavior: reduced ? 'auto' : 'smooth' });
  };

  /* ---------- mouse drag-to-scroll (touch uses native swiping) ---------- */
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return undefined;
    let startX = 0;
    let startLeft = 0;
    let dragging = false;
    let moved = false;
    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      dragging = true;
      moved = false;
      startX = e.clientX;
      startLeft = track.scrollLeft;
    };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      if (!moved && Math.abs(dx) > 6) {
        moved = true;
        track.classList.add('is-dragging');
        track.setPointerCapture(e.pointerId);
      }
      if (moved) track.scrollLeft = startLeft - dx;
    };
    const up = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      if (track.hasPointerCapture(e.pointerId)) track.releasePointerCapture(e.pointerId);
      track.classList.remove('is-dragging');
    };
    // A drag must not also count as "open this store".
    const click = (e: MouseEvent) => {
      if (moved) {
        e.preventDefault();
        e.stopPropagation();
        moved = false;
      }
    };
    track.addEventListener('pointerdown', down);
    track.addEventListener('pointermove', move);
    track.addEventListener('pointerup', up);
    track.addEventListener('pointercancel', up);
    track.addEventListener('click', click, true);
    return () => {
      track.removeEventListener('pointerdown', down);
      track.removeEventListener('pointermove', move);
      track.removeEventListener('pointerup', up);
      track.removeEventListener('pointercancel', up);
      track.removeEventListener('click', click, true);
    };
  }, []);

  /* ---------- preview dialog ---------- */
  const openStore = useCallback(
    (i: number) => {
      returnFocus.current = document.activeElement as HTMLElement | null;
      direction.current = 1;
      setOpen(i);
      const dialog = dialogRef.current;
      if (dialog && !dialog.open) {
        dialog.showModal();
        lock();
      }
    },
    [lock]
  );

  const closeStore = useCallback(() => {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    const onClose = () => {
      setOpen(null);
      unlock();
      returnFocus.current?.focus?.();
    };
    dialog.addEventListener('close', onClose);
    return () => dialog.removeEventListener('close', onClose);
  }, [unlock]);

  const step = (delta: number) => {
    direction.current = delta;
    setOpen(o => (o === null ? o : (o + delta + SHOWCASE_STORES.length) % SHOWCASE_STORES.length));
  };

  // Smooth transition between stores inside the preview.
  useGSAP(
    () => {
      if (open === null || !previewRef.current) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const q = gsap.utils.selector(previewRef);
      gsap.fromTo(q('.preview-store'), { autoAlpha: 0, x: 50 * direction.current, rotationY: -8 * direction.current }, { autoAlpha: 1, x: 0, rotationY: 0, duration: duration.component + 0.1, ease: ease.out });
      gsap.fromTo(q('.preview-info > *'), { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: duration.component, stagger: 0.04, ease: ease.out, delay: 0.05 });
    },
    { dependencies: [open], scope: previewRef }
  );

  const current = open === null ? null : SHOWCASE_STORES[open];

  const useLook = () => {
    if (!current) return;
    const theme = { name: current.name, ...current.theme };
    closeStore();
    startDemo('builder', 'showcase', theme);
    // The dialog's close event releases the scroll lock asynchronously; scroll once it has.
    window.setTimeout(() => scrollTo('#demo'), 80);
  };

  return (
    <section id="stores" className="showcase section" aria-labelledby="stores-title">
      <div className="wrap showcase-head">
        <div>
          <Reveal className="section-kicker">
            <span className="kicker-num">04</span>
            <span>Explore stores</span>
          </Reveal>
          <Reveal as="h2" id="stores-title" className="display">
            One platform. <em>Every kind of shop.</em>
          </Reveal>
          <Reveal as="p" className="lede">
            Fashion, handmade goods, jewelry, cosmetics, home décor or tech accessories — each store keeps its own personality on the same Nabdew foundations.
          </Reveal>
        </div>
        <div className="showcase-controls">
          <span className="tag tag--outline">
            <Palette size={13} aria-hidden="true" /> Illustrative demo stores — not real Nabdew customers
          </span>
          <div className="showcase-nav">
            <span className="showcase-count" aria-live="polite">
              <b>{String(index + 1).padStart(2, '0')}</b> / {String(SHOWCASE_STORES.length).padStart(2, '0')}
            </span>
            <button type="button" className="icon-btn" onClick={() => go(-1)} disabled={index === 0} aria-label="Previous store">
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <button type="button" className="icon-btn" onClick={() => go(1)} disabled={index === SHOWCASE_STORES.length - 1} aria-label="Next store">
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <div ref={trackRef} className="showcase-track" role="list" aria-label="Demo storefronts">
        {SHOWCASE_STORES.map((store, i) => (
          <div className="store-slide" role="listitem" key={store.id} style={{ '--accent': store.theme.accent } as CSSProperties}>
            {finePointer ? (
              <TiltedCard
                containerWidth="var(--card-w)"
                containerHeight="var(--card-h)"
                imageWidth="var(--card-w)"
                imageHeight="var(--card-h)"
                rotateAmplitude={9}
                scaleOnHover={1.03}
                radius={22}
                glare={0.22}
                shadow={0.35}
                showTooltip={false}
                gyroscope={false}
                intro={false}
                altText={`Open the ${store.name} demo store`}
                captionText={`Open the ${store.name} demo store (${store.category})`}
                onClick={() => openStore(i)}
                displayOverlayContent
                overlayDepth={34}
                overlayContent={<StoreLabel store={store} index={i} />}
              >
                <TiltedCardLayer depth={12}>
                  <StoreFace store={store} />
                </TiltedCardLayer>
              </TiltedCard>
            ) : (
              <button type="button" className="store-card-plain" onClick={() => openStore(i)} aria-label={`Open the ${store.name} demo store (${store.category})`}>
                <StoreFace store={store} />
                <StoreLabel store={store} index={i} />
              </button>
            )}
          </div>
        ))}
        <div className="store-slide store-slide--end" role="listitem">
          <div className="store-end">
            <b>Your store could be next.</b>
            <a href="#demo" className="btn btn--green" onClick={() => startDemo('builder', 'showcase-end')}>
              Build yours in the demo <ArrowRight size={16} aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>

      <dialog ref={dialogRef} className="store-dialog" aria-labelledby="store-dialog-title" onClick={e => e.target === e.currentTarget && closeStore()}>
        {current && (
          <div ref={previewRef} className="preview" style={{ '--accent': current.theme.accent, '--bg': current.theme.bg } as CSSProperties}>
            <div className="preview-store">
              <Storefront name={current.name} products={current.products} theme={current.theme} heroLine={current.heroLine} categories={['All', 'New', 'Bestsellers', 'Gifts']} cartCount={1} />
            </div>
            <div className="preview-info">
              <span className="tag tag--outline">Illustrative demo store</span>
              <h3 id="store-dialog-title">{current.name}</h3>
              <p className="preview-meta">
                {current.category} · <MapPin size={13} aria-hidden="true" /> {current.city}
              </p>
              <p>{current.tagline}</p>
              <ul className="preview-products">
                {current.products.map(p => (
                  <li key={p.name}>
                    <span>{p.name}</span>
                    <b>{formatTND(p.price)}</b>
                  </li>
                ))}
              </ul>
              <p className="preview-url">{current.name.toLowerCase().replace(/[^a-z0-9]+/g, '')}.nabdew.com · sample address</p>
              <div className="preview-actions">
                <button type="button" className="btn btn--green" onClick={useLook}>
                  Use this look in the live demo <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
              <div className="preview-nav">
                <button type="button" className="icon-btn" onClick={() => step(-1)} aria-label="Previous demo store">
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
                <span>
                  {String((open ?? 0) + 1).padStart(2, '0')} / {String(SHOWCASE_STORES.length).padStart(2, '0')}
                </span>
                <button type="button" className="icon-btn" onClick={() => step(1)} aria-label="Next demo store">
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              </div>
            </div>
            <button type="button" className="dialog-close" onClick={closeStore} aria-label="Close store preview">
              <X size={20} aria-hidden="true" />
            </button>
          </div>
        )}
      </dialog>
    </section>
  );
}
