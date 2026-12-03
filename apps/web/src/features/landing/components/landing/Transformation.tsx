'use client';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { gsap, ScrollTrigger, useGSAP } from '../../lib/gsap';
import { mq } from '../../lib/animations';
import ScrollReveal from '../react-bits/ScrollReveal';
import { Reveal } from '../motion/Reveal';
import { StatusPill } from '../ui/mocks';
import { Check, MessageCircle, X } from '../ui/icons';
import { formatTNDShort } from '../../lib/format';
import type { OrderStatus } from '../../lib/demo-data';

interface Card {
  channel: 'Instagram' | 'Facebook' | 'WhatsApp' | 'TikTok';
  handle: string;
  message: string;
  order: { id: string; name: string; city: string; total: number; status: OrderStatus };
  /** before x,y,rotation then after x,y — in % of the board (desktop | mobile) */
  d: [number, number, number, number, number];
  m: [number, number, number, number, number];
}

const CARDS: Card[] = [
  { channel: 'Instagram', handle: '@mehdi.t', message: 'Price please?', order: { id: '1044', name: 'Mehdi T.', city: 'Tunis', total: 45, status: 'received' }, d: [3, 7, -7, 7, 26], m: [2, 4, -6, 6, 18] },
  { channel: 'Facebook', handle: 'Sarra K.', message: 'Is the blue one still available?', order: { id: '1043', name: 'Sarra K.', city: 'Sousse', total: 64, status: 'received' }, d: [58, 2, 5, 7, 54], m: [50, 11, 6, 52, 18] },
  { channel: 'WhatsApp', handle: 'Ines H.', message: 'Do you deliver to Nabeul?', order: { id: '1042', name: 'Ines H.', city: 'Nabeul', total: 39, status: 'confirmed' }, d: [30, 36, -3, 37, 26], m: [8, 36, 4, 6, 44] },
  { channel: 'Instagram', handle: '@omar.l', message: 'I sent my address yesterday…', order: { id: '1041', name: 'Omar L.', city: 'Bizerte', total: 83, status: 'confirmed' }, d: [70, 40, 8, 37, 54], m: [48, 44, -5, 52, 44] },
  { channel: 'TikTok', handle: '@yasmine.b', message: 'Can I pay cash on delivery?', order: { id: '1040', name: 'Yasmine B.', city: 'Ariana', total: 70, status: 'shipped' }, d: [5, 64, 4, 67, 26], m: [3, 71, -3, 6, 70] },
  { channel: 'WhatsApp', handle: 'Ahmed M.', message: 'Where is my order??', order: { id: '1039', name: 'Ahmed M.', city: 'Sfax', total: 46, status: 'shipped' }, d: [44, 70, -6, 67, 54], m: [52, 76, 7, 52, 70] }
];

const BEFORE = ['Scattered messages across four apps', 'The same price question, again and again', 'Orders tracked in notebooks and screenshots', 'No idea where a parcel is'];
const AFTER = ['A professional storefront with real prices', 'One structured order dashboard', 'Products and stock, organised', 'Every delivery tracked in one place'];

export function Transformation() {
  const root = useRef<HTMLElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const tween = useRef<gsap.core.Tween | null>(null);
  const [after, setAfter] = useState(false);
  const [scrollDriven, setScrollDriven] = useState(false);

  // A single CSS variable (--t, 0 = before, 1 = after) drives every card, face, the order board and the progress bar.
  const apply = useCallback((t: number) => {
    grid.current?.style.setProperty('--t', t.toFixed(4));
    setAfter(prev => (prev !== t >= 0.5 ? t >= 0.5 : prev));
  }, []);

  // Scroll drives the transformation: pinned and scrubbed on desktop, scrubbed in place on smaller screens.
  // Fully reversible — scrolling back up scatters the messages again.
  useGSAP(
    () => {
      const el = grid.current;
      if (!el) return;
      const mm = gsap.matchMedia();
      const ease = gsap.parseEase('power1.inOut');
      mm.add(mq.desktopMotion, () => {
        setScrollDriven(true);
        apply(0);
        const st = ScrollTrigger.create({
          trigger: el,
          start: 'center center',
          end: () => `+=${Math.round(window.innerHeight * 1.1)}`,
          pin: true,
          scrub: true,
          anticipatePin: 1,
          invalidateOnRefresh: true,
          onUpdate: self => apply(ease(self.progress))
        });
        return () => st.kill();
      });
      mm.add(mq.mobileMotion, () => {
        setScrollDriven(true);
        apply(0);
        const board = el.querySelector('.tx-board');
        const st = ScrollTrigger.create({
          trigger: board,
          start: 'top 80%',
          end: 'bottom 45%',
          scrub: true,
          onUpdate: self => apply(ease(self.progress))
        });
        return () => st.kill();
      });
      mm.add(mq.reduced, () => {
        setScrollDriven(false);
      });
      return () => mm.revert();
    },
    { scope: root }
  );

  // Reduced motion: no scroll animation — a simple Before / After switch instead.
  const show = useCallback(
    (target: number) => {
      tween.current?.kill();
      apply(target);
    },
    [apply]
  );

  useEffect(() => () => void tween.current?.kill(), []);

  return (
    <section id="idea" ref={root} className="tx section" aria-labelledby="tx-title">
      <div className="wrap">
        <Reveal className="section-kicker">
          <span className="kicker-num">01</span>
          <span>The idea</span>
        </Reveal>
        <div id="tx-title">
          <ScrollReveal containerClassName="tx-statement" textClassName="tx-statement-text" baseOpacity={0.14} blurStrength={3} stagger={0.04} wordAnimationEnd="bottom 55%">
            Your customers are already asking. Nabdew turns every message into an order you can actually manage.
          </ScrollReveal>
        </div>

        <div ref={grid} className="tx-grid" style={{ '--t': 0 } as CSSProperties}>
          <Reveal className="tx-copy" stagger={0.1}>
            <div className={`tx-list ${after ? '' : 'is-on'}`}>
              <h3>
                <span className="tag tag--muted">Before Nabdew</span>
              </h3>
              <ul>
                {BEFORE.map(b => (
                  <li key={b}>
                    <X size={15} aria-hidden="true" /> {b}
                  </li>
                ))}
              </ul>
            </div>
            <div className={`tx-list tx-list--after ${after ? 'is-on' : ''}`}>
              <h3>
                <span className="tag tag--lime">After Nabdew</span>
              </h3>
              <ul>
                {AFTER.map(a => (
                  <li key={a}>
                    <Check size={15} aria-hidden="true" /> {a}
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>

          <div className="tx-demo">
            <div className="tx-board" role="img" aria-label={after ? 'After Nabdew: six customer messages organised as orders in three columns — new, confirmed and shipped.' : 'Before Nabdew: six customer messages scattered across Instagram, Facebook, WhatsApp and TikTok.'}>
              <div className="tx-panel" aria-hidden="true">
                <div className="tx-panel-head">
                  <b>Orders</b>
                  <span>Dar Studio · today</span>
                </div>
                <div className="tx-cols">
                  <span>New</span>
                  <span>Confirmed</span>
                  <span>Shipped</span>
                </div>
              </div>
              {CARDS.map(c => (
                <div
                  key={c.order.id}
                  className="tx-card"
                  aria-hidden="true"
                  style={
                    {
                      '--bx': c.d[0], '--by': c.d[1], '--br': c.d[2], '--ax': c.d[3], '--ay': c.d[4],
                      '--mbx': c.m[0], '--mby': c.m[1], '--mbr': c.m[2], '--max': c.m[3], '--may': c.m[4]
                    } as CSSProperties
                  }
                >
                  <div className="tx-face tx-face--before">
                    <span className={`chan chan--${c.channel.toLowerCase()}`}>
                      <MessageCircle size={11} /> {c.channel}
                    </span>
                    <b>{c.handle}</b>
                    <p>{c.message}</p>
                  </div>
                  <div className="tx-face tx-face--after">
                    <span className="tx-order-id">#{c.order.id}</span>
                    <b>{c.order.name}</b>
                    <small>
                      {c.order.city} · {formatTNDShort(c.order.total)}
                    </small>
                    <StatusPill status={c.order.status} />
                  </div>
                </div>
              ))}
            </div>
            {scrollDriven ? (
              <div className="tx-progress" aria-hidden="true">
                <span className={after ? '' : 'is-on'}>Before</span>
                <span className="tx-progress-bar">
                  <i />
                </span>
                <span className={after ? 'is-on' : ''}>After</span>
                <small>Keep scrolling</small>
              </div>
            ) : (
              <div className="tx-controls">
                <button type="button" className={`seg ${!after ? 'is-on' : ''}`} onClick={() => show(0)} aria-pressed={!after}>
                  Before
                </button>
                <button type="button" className={`seg ${after ? 'is-on' : ''}`} onClick={() => show(1)} aria-pressed={after}>
                  After
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
