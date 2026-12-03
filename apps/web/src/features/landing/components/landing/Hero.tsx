'use client';
import Link from 'next/link';
import { useRef, type CSSProperties } from 'react';
import { gsap, useGSAP } from '../../lib/gsap';
import { duration, ease } from '../../lib/animations';
import { startDemo } from '../../lib/demo-events';
import { BrandScene } from '../three/BrandScene';
import { MagneticButton } from '../motion/MagneticButton';
import GradualBlur from '../react-bits/GradualBlur';
import { ArrowRight, Check, TrendingUp } from '../ui/icons';
import { DashboardMock, OrderToast, PhoneFrame, SalesChart, Storefront, TrackingCard } from '../ui/mocks';
import { ProductArt } from '../ui/ProductArt';
import { INITIAL_PRODUCTS } from '../../lib/demo-data';
import { formatTND } from '../../lib/format';

const HERO_ORDERS = [
  { id: '1043', customer: 'Sarra K.', total: 64, status: 'received' as const },
  { id: '1042', customer: 'Yasmine B.', total: 70.5, status: 'shipped' as const },
  { id: '1041', customer: 'Ahmed M.', total: 46, status: 'delivered' as const }
];

const enter = (d: number) => ({ '--d': `${d}s` }) as CSSProperties;

export function Hero() {
  const root = useRef<HTMLElement>(null);
  const progress = useRef(0);

  useGSAP(
    () => {
      document.documentElement.classList.add('hero-armed');
      const mm = gsap.matchMedia();
      mm.add(
        { desktop: '(min-width: 1024px)', motion: '(prefers-reduced-motion: no-preference)', fine: '(hover: hover) and (pointer: fine)' },
        context => {
          const { desktop, motion, fine } = context.conditions as { desktop: boolean; motion: boolean; fine: boolean };
          const cards = gsap.utils.toArray<HTMLElement>('.layer-card');
          const floats = gsap.utils.toArray<HTMLElement>('.layer-float');
          const rig = root.current?.querySelector<HTMLElement>('.hero-rig');
          const stage = root.current?.querySelector<HTMLElement>('.hero-stage');
          if (!rig || !stage) return;

          if (!motion) {
            gsap.set(cards, { autoAlpha: 1 });
            return;
          }

          // 1 — Cinematic assembly of the product composition (copy enters via CSS for a fast LCP).
          const intro = gsap.timeline({ delay: 0.45, defaults: { ease: ease.expo } });
          intro
            .fromTo(rig, { rotationX: desktop ? 22 : 0, rotationY: desktop ? -30 : 0, y: 50 }, { rotationX: desktop ? 8 : 0, rotationY: desktop ? -16 : 0, y: 0, duration: 1.6 }, 0)
            .fromTo(
              cards,
              { autoAlpha: 0, y: 70, scale: 0.92 },
              { autoAlpha: 1, y: 0, scale: 1, duration: duration.cinematic, stagger: 0.1 },
              0.1
            )
            .fromTo('.hero .chart-line', { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 1.4, ease: ease.inOut }, 0.6)
            .fromTo('.hero .toast', { x: 30 }, { x: 0, duration: duration.section, ease: 'back.out(1.6)' }, 0.95);

          // 2 — Ambient floating, only while the hero is on screen.
          const loops = floats.map((el, i) =>
            gsap.to(el, { y: i % 2 ? -10 : 10, duration: 3.4 + i * 0.37, ease: ease.float, repeat: -1, yoyo: true, paused: true })
          );
          const st = gsap.timeline({
            scrollTrigger: {
              trigger: root.current,
              start: 'top top',
              end: 'bottom top',
              scrub: 0.6,
              onUpdate: self => {
                progress.current = self.progress;
              },
              onToggle: self => loops.forEach(l => (self.isActive ? l.play() : l.pause()))
            }
          });
          intro.eventCallback('onComplete', () => loops.forEach(l => l.play()));

          // 3 — Scroll-driven rotation: the composition tilts back and recedes as the story begins.
          st.to(stage, { rotationX: desktop ? 18 : 0, y: desktop ? -40 : -24, scale: desktop ? 0.9 : 0.96, ease: ease.none }, 0).to(
            '.hero-copy',
            { y: -60, autoAlpha: 0.15, ease: ease.none },
            0
          );

          // 4 — Pointer-driven perspective (fine pointers on desktop only).
          if (desktop && fine) {
            const rx = gsap.quickTo(rig, 'rotationX', { duration: 0.9, ease: ease.out });
            const ry = gsap.quickTo(rig, 'rotationY', { duration: 0.9, ease: ease.out });
            const onMove = (e: PointerEvent) => {
              const nx = e.clientX / window.innerWidth - 0.5;
              const ny = e.clientY / window.innerHeight - 0.5;
              rx(8 - ny * 10);
              ry(-16 + nx * 16);
            };
            const onLeave = () => {
              rx(8);
              ry(-16);
            };
            window.addEventListener('pointermove', onMove, { passive: true });
            document.documentElement.addEventListener('pointerleave', onLeave);
            return () => {
              window.removeEventListener('pointermove', onMove);
              document.documentElement.removeEventListener('pointerleave', onLeave);
            };
          }
          return undefined;
        }
      );
      return () => mm.revert();
    },
    { scope: root }
  );

  return (
    <section id="top" ref={root} className="hero" aria-labelledby="hero-title">
      <BrandScene variant="hero" progressRef={progress} />
      <div className="hero-inner wrap">
        <div className="hero-copy">
          <p className="hero-eyebrow enter" style={enter(0.05)}>
            <span className="pulse-dot" aria-hidden="true" /> Commerce for Tunisia’s social sellers
          </p>
          <h1 id="hero-title" className="hero-title">
            <span className="line">
              <span className="enter-mask" style={enter(0.12)}>
                Great things
              </span>
            </span>
            <span className="line">
              <span className="enter-mask" style={enter(0.22)}>
                start <em>small.</em>
              </span>
            </span>
          </h1>
          <p className="hero-sub enter" style={enter(0.42)}>
            Turn your passion into a business.
          </p>
          <p className="hero-desc enter" style={enter(0.5)}>
            Create your online store, manage your orders and track every delivery. Everything your business needs, in one place.
          </p>
          <div className="hero-ctas enter" style={enter(0.6)}>
            <MagneticButton>
              <Link href="/register" className="btn btn--lime btn--lg">
                Create your store <ArrowRight size={18} aria-hidden="true" />
              </Link>
            </MagneticButton>
            <a href="#demo" className="btn btn--ghost-light btn--lg" onClick={() => startDemo('orders', 'hero-demo')}>
              Explore the demo
            </a>
          </div>
          <ul className="hero-notes enter" style={enter(0.7)}>
            <li>
              <Check size={14} aria-hidden="true" /> No coding needed
            </li>
            <li>
              <Check size={14} aria-hidden="true" /> Built for cash on delivery
            </li>
          </ul>
          <p className="hero-ar enter" style={enter(0.8)} lang="ar-TN" dir="rtl">
            كلّ حاجة كبيرة تبدأ صغيرة
          </p>
        </div>

        {/* Decorative product composition — the same capabilities are described in text above and below. */}
        <div className="hero-visual" aria-hidden="true">
          <div className="hero-stage">
            <div className="hero-rig">
              <div className="layer layer--dash" style={{ '--z': '-50px' } as CSSProperties}>
                <div className="layer-float">
                  <div className="layer-card">
                    <DashboardMock orders={HERO_ORDERS} chartId="hero" store="Dar Studio" merchant="Amira" />
                  </div>
                </div>
              </div>
              <div className="layer layer--phone" style={{ '--z': '120px' } as CSSProperties}>
                <div className="layer-float">
                  <div className="layer-card">
                    <PhoneFrame>
                      <Storefront name="Dar Studio" products={INITIAL_PRODUCTS} compact cartCount={2} heroLine="Woven by hand." />
                    </PhoneFrame>
                  </div>
                </div>
              </div>
              <div className="layer layer--product" style={{ '--z': '80px' } as CSSProperties}>
                <div className="layer-float">
                  <div className="layer-card product-chip">
                    <ProductArt kind="fouta" tone="#F1F3E8" />
                    <div>
                      <b>Handwoven fouta</b>
                      <small>{formatTND(45)}</small>
                    </div>
                    <span className="stock-tag">14 in stock</span>
                  </div>
                </div>
              </div>
              <div className="layer layer--toast" style={{ '--z': '170px' } as CSSProperties}>
                <div className="layer-float">
                  <div className="layer-card">
                    <OrderToast detail={`Sarra K. · Sousse · ${formatTND(64)}`} />
                  </div>
                </div>
              </div>
              <div className="layer layer--track" style={{ '--z': '140px' } as CSSProperties}>
                <div className="layer-float">
                  <div className="layer-card">
                    <TrackingCard status="shipped" compact orderId="1042" store="Dar Studio" total={70.5} />
                  </div>
                </div>
              </div>
              <div className="layer layer--sales" style={{ '--z': '60px' } as CSSProperties}>
                <div className="layer-float">
                  <div className="layer-card sales-chip">
                    <span className="sales-ico">
                      <TrendingUp size={14} />
                    </span>
                    <div>
                      <small>Delivered this week</small>
                      <b>41 orders</b>
                    </div>
                    <SalesChart series={[3, 5, 4, 7, 6, 9, 11]} id="hero-mini" className="chart--mini" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <a href="#idea" className="hero-cue enter" style={enter(1.1)}>
        <span>From idea to first order</span>
        <i aria-hidden="true" />
      </a>
      <GradualBlur position="bottom" height="5.5rem" strength={1.4} layers={6} curve="bezier" zIndex={3} />
    </section>
  );
}
