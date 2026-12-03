'use client';
import { useRef } from 'react';
import { gsap, ScrollTrigger, useGSAP } from '../../lib/gsap';
import { ease, mq } from '../../lib/animations';
import { Reveal } from '../motion/Reveal';
import { Check } from '../ui/icons';
import { SceneCreate, SceneDeliver, SceneGrow, SceneSell } from './StoryScenes';

const CHAPTERS = [
  {
    id: 'create',
    num: '01',
    label: 'Create',
    title: 'Your idea. Your own store.',
    body: 'Pick a name, add your products and prices, and share one link everywhere you already sell. No code, no developer.',
    points: ['Your branding and categories', 'Products and prices in dinars', 'Cash-on-delivery checkout'],
    Scene: SceneCreate
  },
  {
    id: 'sell',
    num: '02',
    label: 'Sell',
    title: 'Every order, under control.',
    body: 'Orders land in one dashboard instead of scattered DMs. Confirm in a tap, keep stock accurate and keep customers informed.',
    points: ['One inbox for every order', 'Inventory that updates itself', 'Customer confirmations'],
    Scene: SceneSell
  },
  {
    id: 'deliver',
    num: '03',
    label: 'Deliver',
    title: 'Know where every order is.',
    body: 'Follow each parcel from confirmation to the doorstep, and give customers a tracking page they can open anytime.',
    points: ['Received → Confirmed → Prepared → Shipped → Delivered', 'Shareable tracking page', 'Cash-on-delivery status'],
    Scene: SceneDeliver
  },
  {
    id: 'grow',
    num: '04',
    label: 'Grow',
    title: 'Small steps. Bigger results.',
    body: 'See what sells, what gets delivered and what you actually earn, so every next decision is a little easier.',
    points: ['Sales and delivered orders', 'Best-performing products', 'Estimated profit'],
    Scene: SceneGrow
  }
] as const;

const group = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/* ---------- Per-chapter build timelines (shared by the pinned desktop story and mobile) ---------- */

function buildCreate(scene: Element) {
  const q = gsap.utils.selector(scene);
  return gsap
    .timeline()
    .from(q('[data-piece="brand"]'), { autoAlpha: 0, y: -14, duration: 0.1 }, 0)
    .from(q('[data-piece="banner"]'), { autoAlpha: 0, y: 18, scale: 0.94, duration: 0.14 }, 0.08)
    .from(q('[data-piece="categories"] span'), { autoAlpha: 0, x: -12, stagger: 0.025, duration: 0.08 }, 0.18)
    .from(q('.sf-card'), { autoAlpha: 0, y: 26, scale: 0.92, stagger: 0.05, duration: 0.12 }, 0.26)
    .from(q('.sf-card [data-piece="price"]'), { autoAlpha: 0, y: 6, stagger: 0.04, duration: 0.08 }, 0.42)
    .from(q('[data-piece="control"]'), { autoAlpha: 0, scale: 0.6, stagger: 0.03, duration: 0.08 }, 0.5);
}

function buildSell(scene: Element) {
  const q = gsap.utils.selector(scene);
  const stockEl = q('[data-sell="stock"]')[0] as HTMLElement | undefined;
  const stock = { v: 14 };
  return gsap
    .timeline()
    .fromTo(q('[data-sell="toast"]'), { autoAlpha: 0, y: -30, scale: 0.92 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.1 }, 0)
    .fromTo(q('[data-sell="row"]'), { autoAlpha: 0, x: -24 }, { autoAlpha: 1, x: 0, duration: 0.1 }, 0.08)
    .fromTo(q('[data-sell="inventory"]'), { autoAlpha: 0.35, y: 10 }, { autoAlpha: 1, y: 0, duration: 0.08 }, 0.16)
    .fromTo(
      stock,
      { v: 14 },
      {
        v: 13,
        duration: 0.06,
        onUpdate: () => {
          if (stockEl) stockEl.textContent = String(Math.round(stock.v));
        }
      },
      0.22
    )
    .fromTo(q('[data-sell="confirm"]'), { autoAlpha: 0, scale: 0.8 }, { autoAlpha: 1, scale: 1, duration: 0.08 }, 0.3)
    .fromTo(q('[data-sell="pill-new"]'), { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.04 }, 0.36)
    .fromTo(q('[data-sell="pill-confirmed"]'), { autoAlpha: 0, scale: 0.7 }, { autoAlpha: 1, scale: 1, duration: 0.05 }, 0.37)
    .fromTo(q('[data-sell="notify"]'), { autoAlpha: 0, x: 40 }, { autoAlpha: 1, x: 0, duration: 0.12 }, 0.44);
}

function buildDeliver(scene: Element) {
  const q = gsap.utils.selector(scene);
  const route = scene.querySelector<SVGPathElement>('[data-deliver="route"]') ?? undefined;
  const tl = gsap
    .timeline()
    .fromTo(q('[data-deliver="route"]'), { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.5, ease: ease.none }, 0.04)
    .fromTo(q('[data-deliver="bar"]'), { scaleX: 0 }, { scaleX: 1, duration: 0.5, ease: ease.none }, 0.04)
    .fromTo(
      q('[data-deliver="step"] .dot'),
      { scale: 0.45, backgroundColor: 'rgba(221,233,221,0.18)', color: 'rgba(0,0,0,0)' },
      { scale: 1, backgroundColor: '#D5F45B', color: '#123D32', stagger: 0.12, duration: 0.04 },
      0.04
    )
    .fromTo(q('[data-deliver="tracking"]'), { autoAlpha: 0, y: 30 }, { autoAlpha: 1, y: 0, duration: 0.12 }, 0.32);
  if (route) {
    const parcel = q('[data-deliver="parcel"]');
    const path = { path: route, align: route, alignOrigin: [0.5, 0.5] as [number, number] };
    gsap.set(parcel, { motionPath: { ...path, start: 0, end: 0 } });
    tl.to(parcel, { motionPath: { ...path, start: 0, end: 1 }, duration: 0.5, ease: ease.none }, 0.04);
  }
  return tl;
}

function buildGrow(scene: Element) {
  const q = gsap.utils.selector(scene);
  const tl = gsap
    .timeline()
    .fromTo(q('.chart-line'), { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.42, ease: ease.inOut }, 0.02)
    .fromTo(q('.chart-area'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 }, 0.12)
    .fromTo(q('.chart-dot'), { scale: 0, transformOrigin: '50% 50%' }, { scale: 1, duration: 0.06 }, 0.42);
  q('[data-grow="count"]').forEach((el, i) => {
    const target = Number((el as HTMLElement).dataset.value) || 0;
    const proxy = { v: 0 };
    tl.fromTo(proxy, { v: 0 }, { v: target, duration: 0.4, ease: ease.out, onUpdate: () => void (el.textContent = group(proxy.v)) }, 0.04 + i * 0.05);
  });
  q('[data-grow="bar"]').forEach((el, i) => {
    const share = Number((el as HTMLElement).dataset.share) || 0;
    tl.fromTo(el, { scaleX: 0 }, { scaleX: share, duration: 0.24 }, 0.3 + i * 0.06);
  });
  return tl;
}

const BUILDERS = [buildCreate, buildSell, buildDeliver, buildGrow];
const DEVICE_TURN = [-7, 6, -5, 0];

export function ScrollStory() {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const section = root.current;
      if (!section) return;
      const q = gsap.utils.selector(section);
      const mm = gsap.matchMedia();

      // Desktop: pinned, scroll-scrubbed and fully reversible.
      mm.add(mq.desktopMotion, () => {
        const pin = q('.story-pin')[0];
        const texts = q('.chapter-text');
        const scenes = q('.chapter-scene');
        const device = q('.story-device')[0];
        const rail = q('.rail-fill')[0];
        const steps = q('.rail-step');

        gsap.set(texts.slice(1), { autoAlpha: 0, y: 50 });
        gsap.set(scenes.slice(1), { autoAlpha: 0, rotationY: 26, z: -180, x: 70 });
        gsap.set(device, { rotationY: DEVICE_TURN[0], rotationX: 6 });

        const setActive = (index: number) => {
          section.dataset.active = String(index);
          steps.forEach((s, i) => s.classList.toggle('is-on', i <= index));
        };
        setActive(0);

        const tl = gsap.timeline({
          defaults: { ease: ease.none },
          scrollTrigger: {
            trigger: pin,
            start: 'top top',
            end: () => `+=${Math.round(window.innerHeight * 3.6)}`,
            pin: true,
            scrub: 0.8,
            anticipatePin: 1,
            invalidateOnRefresh: true,
            onUpdate: self => setActive(Math.min(3, Math.floor(self.progress * 4 * 0.999)))
          }
        });

        tl.fromTo(rail, { scaleY: 0 }, { scaleY: 1, duration: 4 }, 0);
        tl.add(buildCreate(scenes[0]), 0.02);
        for (let i = 0; i < 3; i++) {
          const at = i + 0.8;
          tl.to(texts[i], { autoAlpha: 0, y: -50, duration: 0.16, ease: ease.inOut }, at)
            .fromTo(texts[i + 1], { autoAlpha: 0, y: 50 }, { autoAlpha: 1, y: 0, duration: 0.18, ease: ease.out }, at + 0.1)
            .to(scenes[i], { autoAlpha: 0, rotationY: -26, z: -180, x: -70, duration: 0.2, ease: ease.inOut }, at - 0.02)
            .fromTo(scenes[i + 1], { autoAlpha: 0, rotationY: 26, z: -180, x: 70 }, { autoAlpha: 1, rotationY: 0, z: 0, x: 0, duration: 0.22, ease: ease.out }, at + 0.08)
            .to(device, { rotationY: DEVICE_TURN[i + 1], rotationX: i === 2 ? 0 : 4, duration: 0.3, ease: ease.inOut }, at - 0.04);
          tl.add(BUILDERS[i + 1](scenes[i + 1]), i + 1.12);
        }
        tl.to({}, { duration: 0.12 }, 3.88); // brief hold on the last chapter before release

        return () => {
          delete section.dataset.active;
        };
      });

      // Tablet & mobile: no pinning — each chapter plays its short build once as it scrolls in.
      mm.add(mq.mobileMotion, () => {
        q('.chapter').forEach((chapter, i) => {
          const scene = chapter.querySelector('.chapter-scene');
          if (!scene) return;
          const tl = BUILDERS[i](scene).pause().timeScale(0.42);
          ScrollTrigger.create({ trigger: chapter, start: 'top 72%', once: true, onEnter: () => tl.play() });
        });
      });

      return () => mm.revert();
    },
    { scope: root }
  );

  return (
    <section id="how" ref={root} className="story" aria-labelledby="story-title">
      <div className="story-intro wrap">
        <Reveal className="section-kicker section-kicker--light">
          <span className="kicker-num">02</span>
          <span>How it works</span>
        </Reveal>
        <Reveal as="h2" id="story-title" className="display display--light">
          From a small idea <em>to a real business.</em>
        </Reveal>
      </div>
      <div className="story-pin">
        <div className="story-grid wrap">
          <div className="story-rail" aria-hidden="true">
            <span className="rail-track">
              <span className="rail-fill" />
            </span>
            {CHAPTERS.map(c => (
              <span className="rail-step" key={c.id}>
                <b>{c.num}</b> {c.label}
              </span>
            ))}
          </div>
          <div className="story-device" aria-hidden="true">
            <span className="device-glow" />
          </div>
          {CHAPTERS.map(({ Scene, ...c }) => (
            <article className={`chapter chapter--${c.id}`} key={c.id} aria-labelledby={`ch-${c.id}`}>
              <div className="chapter-text">
                <span className="chapter-num">
                  {c.num} — {c.label}
                </span>
                <h3 id={`ch-${c.id}`}>{c.title}</h3>
                <p>{c.body}</p>
                <ul>
                  {c.points.map(p => (
                    <li key={p}>
                      <Check size={14} aria-hidden="true" /> {p}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="chapter-scene" aria-hidden="true">
                <Scene />
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
