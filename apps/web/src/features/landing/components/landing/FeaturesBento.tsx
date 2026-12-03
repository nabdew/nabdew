'use client';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Reveal } from '../motion/Reveal';
import { CountUp } from '../motion/CountUp';
import ClickSpark from '../react-bits/ClickSpark';
import { DEFAULT_THEME, Storefront, TrackingCard, StatusPill, PhoneFrame } from '../ui/mocks';
import { ProductArt } from '../ui/ProductArt';
import { BarChartIcon } from '../ui/BarChartIcon';
import { Check, Minus, Package, Palette, Plus, RotateCcw, ShoppingBag, Smartphone, TrendingUp, Truck } from '../ui/icons';
import { ACCENT_SWATCHES, ANALYTICS, INITIAL_PRODUCTS, ORDER_STEPS, type OrderStatus, type Period } from '../../lib/demo-data';
import { formatTND, formatTNDShort } from '../../lib/format';

/* ---------------------------------------------------------------------------------------------- */
/* Spotlight grid — interaction model adapted from React Bits "Magic Bento" (border glow + spotlight
   that follows the pointer across cards), rebuilt on CSS custom properties so the cards themselves
   stay plain, accessible markup. */
/* ---------------------------------------------------------------------------------------------- */

function useSpotlight<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const grid = ref.current;
    if (!grid) return undefined;
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!fine.matches || reduced.matches) return undefined;
    let raf = 0;
    let px = 0;
    let py = 0;
    const paint = () => {
      raf = 0;
      grid.querySelectorAll<HTMLElement>('.bento-card').forEach(card => {
        const r = card.getBoundingClientRect();
        const x = px - r.left;
        const y = py - r.top;
        const dx = Math.max(r.left - px, 0, px - r.right);
        const dy = Math.max(r.top - py, 0, py - r.bottom);
        const dist = Math.hypot(dx, dy);
        const glow = Math.max(0, 1 - dist / 260);
        card.style.setProperty('--mx', `${x}px`);
        card.style.setProperty('--my', `${y}px`);
        card.style.setProperty('--glow', glow.toFixed(3));
      });
    };
    const onMove = (e: PointerEvent) => {
      px = e.clientX;
      py = e.clientY;
      if (!raf) raf = requestAnimationFrame(paint);
    };
    const onLeave = () => grid.querySelectorAll<HTMLElement>('.bento-card').forEach(c => c.style.setProperty('--glow', '0'));
    grid.addEventListener('pointermove', onMove);
    grid.addEventListener('pointerleave', onLeave);
    return () => {
      cancelAnimationFrame(raf);
      grid.removeEventListener('pointermove', onMove);
      grid.removeEventListener('pointerleave', onLeave);
    };
  }, []);
  return ref;
}

function Card({ area, icon, kicker, title, body, children, tone = 'light' }: { area: string; icon: ReactNode; kicker: string; title: string; body: string; children: ReactNode; tone?: 'light' | 'dark' | 'sage' }) {
  return (
    <article className={`bento-card bento-card--${tone} bento-card--${area}`} style={{ gridArea: area } as CSSProperties} aria-labelledby={`bento-${area}`} data-reveal-item>
      <header className="bento-head">
        <span className="bento-ico" aria-hidden="true">
          {icon}
        </span>
        <span className="bento-kicker">{kicker}</span>
      </header>
      <h3 id={`bento-${area}`}>{title}</h3>
      <p>{body}</p>
      <div className="bento-demo">{children}</div>
    </article>
  );
}

/* ---------- 1. Store builder ---------- */
function BuilderDemo() {
  const [accent, setAccent] = useState(ACCENT_SWATCHES[0]);
  const [serif, setSerif] = useState(false);
  const accentInk = accent === '#D5F45B' ? '#142821' : '#FFFFFF';
  return (
    <div className="demo-builder">
      <div className="demo-builder-controls">
        <fieldset>
          <legend>Accent colour</legend>
          <div className="swatches">
            {ACCENT_SWATCHES.map(c => (
              <label key={c} className="swatch" style={{ '--c': c } as CSSProperties}>
                <input type="radio" name="bento-accent" value={c} checked={accent === c} onChange={() => setAccent(c)} />
                <span className="sr-only">Accent {c}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Headline style</legend>
          <div className="mini-seg">
            <button type="button" aria-pressed={!serif} onClick={() => setSerif(false)}>
              Modern
            </button>
            <button type="button" aria-pressed={serif} onClick={() => setSerif(true)}>
              Editorial
            </button>
          </div>
        </fieldset>
      </div>
      <div className="demo-builder-preview">
        <span className="preview-label" aria-hidden="true">
          Live preview
        </span>
        <Storefront
          name="Dar Studio"
          products={INITIAL_PRODUCTS}
          checkout={false}
          theme={{ ...DEFAULT_THEME, accent, accentInk, display: serif ? 'serif' : 'sans' }}
          heroLine="Woven by hand."
        />
      </div>
    </div>
  );
}

/* ---------- 2. Inventory ---------- */
function InventoryDemo() {
  const [qty, setQty] = useState(4);
  const status = qty === 0 ? 'Sold out' : qty <= 5 ? 'Low stock' : 'In stock';
  return (
    <div className="demo-inventory">
      <div className="inv-row">
        <ProductArt kind="tote" tone="#EEF1E6" />
        <div className="inv-info">
          <b>Palm-leaf tote</b>
          <small>{formatTND(39)}</small>
        </div>
        <span className={`inv-badge inv-badge--${status.replace(' ', '-').toLowerCase()}`} aria-live="polite">
          {status}
        </span>
      </div>
      <div className="inv-meter" aria-hidden="true">
        <span style={{ transform: `scaleX(${Math.min(qty, 30) / 30})` }} />
      </div>
      <div className="stepper" role="group" aria-label="Available quantity for Palm-leaf tote">
        <button type="button" onClick={() => setQty(q => Math.max(0, q - 1))} disabled={qty === 0} aria-label="Decrease quantity">
          <Minus size={16} aria-hidden="true" />
        </button>
        <output aria-live="polite">
          <CountUp to={qty} duration={0.25} /> <small>available</small>
        </output>
        <button type="button" onClick={() => setQty(q => Math.min(30, q + 1))} disabled={qty === 30} aria-label="Increase quantity">
          <Plus size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/* ---------- 3. Orders ---------- */
function OrdersDemo() {
  const [status, setStatus] = useState<OrderStatus>('received');
  const confirmed = status === 'confirmed';
  return (
    <div className="demo-orders">
        <div className="order-card">
          <div className="order-card-top">
            <span className="order-id">#1043</span>
            <StatusPill status={status} />
          </div>
          <b>Sarra K.</b>
          <small>Sousse · +216 •• ••• 044</small>
          <div className="order-lines">
            <span>1 × Handwoven fouta</span>
            <span>{formatTND(45)}</span>
            <span>Delivery</span>
            <span>{formatTND(7)}</span>
            <span>
              <b>Total · cash on delivery</b>
            </span>
            <span>
              <b>{formatTND(52)}</b>
            </span>
          </div>
        </div>
        <ClickSpark sparkColor={['#D5F45B', '#123D32']} sparkCount={10} sparkRadius={28} sparkSize={9} duration={460} disabled={confirmed} className="order-actions" style={{ height: 'auto' }}>
          {confirmed ? (
            <>
              <span className="confirmed-note" role="status">
                <Check size={15} aria-hidden="true" /> Confirmed — customer notified (demo)
              </span>
              <button type="button" className="link-btn" onClick={() => setStatus('received')}>
                <RotateCcw size={13} aria-hidden="true" /> Undo
              </button>
            </>
          ) : (
            <button type="button" className="btn btn--green btn--sm" onClick={() => setStatus('confirmed')}>
              Confirm order
            </button>
          )}
        </ClickSpark>
      </div>
  );
}

/* ---------- 4. Delivery ---------- */
function DeliveryDemo() {
  const [index, setIndex] = useState(2);
  const status = ORDER_STEPS[index];
  const done = index === ORDER_STEPS.length - 1;
  return (
    <div className="demo-delivery">
      <TrackingCard status={status} compact orderId="1042" store="Dar Studio" total={70.5} />
      <button type="button" className="btn btn--outline btn--sm" onClick={() => setIndex(i => (done ? 0 : i + 1))}>
        {done ? (
          <>
            <RotateCcw size={14} aria-hidden="true" /> Restart shipment
          </>
        ) : (
          <>Advance to “{ORDER_STEPS[index + 1][0].toUpperCase() + ORDER_STEPS[index + 1].slice(1)}”</>
        )}
      </button>
    </div>
  );
}

/* ---------- 5. Analytics ---------- */
function AnalyticsDemo() {
  const [period, setPeriod] = useState<Period>('7d');
  const data = ANALYTICS[period];
  const max = Math.max(...data.series);
  return (
    <div className="demo-analytics">
      <div className="mini-seg mini-seg--dark" role="group" aria-label="Reporting period">
        {(Object.keys(ANALYTICS) as Period[]).map(p => (
          <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)}>
            {ANALYTICS[p].label}
          </button>
        ))}
      </div>
      <div className="an-stats" aria-live="polite">
        <div>
          <small>Delivered sales</small>
          <b>
            <CountUp to={data.revenue} /> DT
          </b>
        </div>
        <div>
          <small>Orders</small>
          <b>
            <CountUp to={data.orders} />
          </b>
        </div>
        <div>
          <small>Delivered</small>
          <b>
            <CountUp to={data.delivered} />
          </b>
        </div>
      </div>
      <div className="an-bars" aria-hidden="true">
        {data.series.map((v, i) => (
          <span key={i} style={{ transform: `scaleY(${(v / max) * 0.92 + 0.08})`, transitionDelay: `${i * 30}ms` }} />
        ))}
      </div>
      <small className="demo-note">Sample figures for illustration.</small>
    </div>
  );
}

/* ---------- 6. Mobile ---------- */
type MobileTab = 'orders' | 'products' | 'stats';
function MobileDemo() {
  const [tab, setTab] = useState<MobileTab>('orders');
  return (
    <div className="demo-mobile">
      <PhoneFrame className="phone--sm">
        <div className="m-app">
          <div className="m-head">
            <small>Dar Studio</small>
            <b>{tab === 'orders' ? 'Orders' : tab === 'products' ? 'Products' : 'Today'}</b>
          </div>
          <div className="m-body" key={tab}>
            {tab === 'orders' &&
              [
                ['1044', 'Mehdi T.', 45, 'received'],
                ['1043', 'Sarra K.', 64, 'confirmed'],
                ['1042', 'Yasmine B.', 70.5, 'shipped']
              ].map(([id, n, t, s]) => (
                <div className="m-row" key={id as string}>
                  <span>
                    <b>#{id}</b>
                    <small>{n}</small>
                  </span>
                  <span>
                    <small>{formatTNDShort(t as number)}</small>
                    <StatusPill status={s as OrderStatus} />
                  </span>
                </div>
              ))}
            {tab === 'products' &&
              INITIAL_PRODUCTS.slice(0, 3).map(p => (
                <div className="m-row" key={p.id}>
                  <ProductArt kind={p.kind} tone="#EEF1E6" className="m-thumb" />
                  <span className="m-grow">
                    <b>{p.name}</b>
                    <small>{p.stock} in stock</small>
                  </span>
                  <small>{formatTNDShort(p.price)}</small>
                </div>
              ))}
            {tab === 'stats' && (
              <div className="m-stats">
                <div>
                  <small>Sales today</small>
                  <b>312 DT</b>
                </div>
                <div>
                  <small>To prepare</small>
                  <b>5</b>
                </div>
                <div className="m-spark">
                  <BarChartIcon />
                </div>
              </div>
            )}
          </div>
          <div className="m-tabs" role="group" aria-label="Merchant app sections">
            {(
              [
                ['orders', 'Orders', <ShoppingBag size={14} key="o" aria-hidden="true" />],
                ['products', 'Products', <Package size={14} key="p" aria-hidden="true" />],
                ['stats', 'Stats', <TrendingUp size={14} key="s" aria-hidden="true" />]
              ] as const
            ).map(([id, label, icon]) => (
              <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>
                {icon}
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      </PhoneFrame>
    </div>
  );
}

export function FeaturesBento() {
  const grid = useSpotlight<HTMLDivElement>();
  return (
    <section id="platform" className="bento section" aria-labelledby="platform-title">
      <div className="wrap">
        <div className="section-head">
          <Reveal className="section-kicker">
            <span className="kicker-num">03</span>
            <span>The platform</span>
          </Reveal>
          <Reveal as="h2" id="platform-title" className="display">
            Less admin. <em>More business.</em>
          </Reveal>
          <Reveal as="p" className="lede">
            Six tools that work together from the first product to the hundredth order. Try each one right here.
          </Reveal>
        </div>
        <Reveal className="bento-grid" stagger={0.07}>
          <div ref={grid} className="bento-grid-inner">
            <Card area="builder" tone="light" icon={<Palette size={16} />} kicker="Store builder" title="A storefront that looks like you." body="Choose colours and type, and your store updates instantly — on every phone.">
              <BuilderDemo />
            </Card>
            <Card area="inventory" tone="sage" icon={<Package size={16} />} kicker="Products & inventory" title="Stock you can trust." body="Prices, variants and quantities in one place. Sold-out items stop selling on their own.">
              <InventoryDemo />
            </Card>
            <Card area="orders" tone="light" icon={<ShoppingBag size={16} />} kicker="Order management" title="Confirm in one tap." body="Every order with the customer, address and cash-on-delivery total — no more screenshots.">
              <OrdersDemo />
            </Card>
            <Card area="delivery" tone="light" icon={<Truck size={16} />} kicker="Delivery tracking" title="Every parcel, every step." body="Move orders from prepared to delivered and keep customers in the loop.">
              <DeliveryDemo />
            </Card>
            <Card area="analytics" tone="dark" icon={<TrendingUp size={16} />} kicker="Business analytics" title="Know what’s working." body="Sales, delivered orders and best sellers, without a spreadsheet.">
              <AnalyticsDemo />
            </Card>
            <Card area="mobile" tone="sage" icon={<Smartphone size={16} />} kicker="Mobile-first" title="Run it from your phone." body="Built for merchants who manage everything between two messages.">
              <MobileDemo />
            </Card>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
