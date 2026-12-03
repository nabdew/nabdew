'use client';
import { useEffect, useMemo, useReducer, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { gsap, useGSAP } from '../../lib/gsap';
import { duration, ease } from '../../lib/animations';
import { ACCENT_SWATCHES, ORDER_STEPS, STATUS_LABEL, THEMES, type OrderStatus } from '../../lib/demo-data';
import { START_DEMO_EVENT, type PlaygroundTab, type StartDemoDetail } from '../../lib/demo-events';
import { formatTND, formatTNDShort, slugify } from '../../lib/format';
import { analytics, initialPlayground, MAX_PRODUCTS, orderTotal, playgroundReducer } from '../../lib/playground-state';
import { Reveal } from '../motion/Reveal';
import { CountUp } from '../motion/CountUp';
import ClickSpark from '../react-bits/ClickSpark';
import { PhoneFrame, StatusPill, Storefront, TrackingCard, type StoreThemeVars } from '../ui/mocks';
import { ProductArt } from '../ui/ProductArt';
import {
  ArrowRight,
  Bell,
  Check,
  Copy,
  Eye,
  LayoutDashboard,
  Link2,
  Minus,
  Package,
  Palette,
  Plus,
  RotateCcw,
  ShoppingBag,
  Trash2,
  TrendingUp,
  Truck
} from '../ui/icons';

const TABS: { id: PlaygroundTab; label: string; Icon: typeof Palette }[] = [
  { id: 'builder', label: 'Store builder', Icon: Palette },
  { id: 'products', label: 'Products', Icon: Package },
  { id: 'orders', label: 'Orders', Icon: ShoppingBag },
  { id: 'deliveries', label: 'Deliveries', Icon: Truck },
  { id: 'analytics', label: 'Analytics', Icon: TrendingUp }
];

type PreviewMode = 'store' | 'tracking';

export function LivePlayground() {
  const [state, dispatch] = useReducer(playgroundReducer, undefined, initialPlayground);
  const [tab, setTab] = useState<PlaygroundTab>('builder');
  const [preview, setPreview] = useState<PreviewMode>('store');
  const [launchNote, setLaunchNote] = useState(false);
  const [copy, setCopy] = useState<'idle' | 'done' | 'error'>('idle');
  const panelRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const focusName = useRef(false);
  const tabRefs = useRef<Record<PlaygroundTab, HTMLButtonElement | null>>({ builder: null, products: null, orders: null, deliveries: null, analytics: null });

  /* ---------- derived ---------- */
  const baseTheme = THEMES.find(t => t.id === state.themeId) ?? THEMES[0];
  const theme: StoreThemeVars = state.override
    ? state.override
    : { ...baseTheme, ...(state.accent ? { accent: state.accent, accentInk: state.accent === '#D5F45B' ? '#142821' : '#FFFFFF' } : {}) };
  const slug = slugify(state.storeName);
  const url = `https://${slug}.nabdew.com`;
  const stats = useMemo(() => analytics(state), [state]);
  const tracked = state.orders.find(o => o.id === state.trackingId) ?? state.orders[0];
  const cartCount = state.orders.filter(o => o.status === 'received').length;

  /* ---------- "Create your store" CTAs land here ---------- */
  useEffect(() => {
    const onStart = (event: Event) => {
      const detail = (event as CustomEvent<StartDemoDetail>).detail;
      if (!detail) return;
      setTab(detail.tab);
      setPreview(detail.tab === 'deliveries' ? 'tracking' : 'store');
      if (detail.theme) dispatch({ type: 'override', theme: detail.theme });
      setLaunchNote(detail.source !== 'showcase');
      if (detail.tab === 'builder') focusName.current = true;
    };
    window.addEventListener(START_DEMO_EVENT, onStart);
    return () => window.removeEventListener(START_DEMO_EVENT, onStart);
  }, []);

  useEffect(() => {
    if (focusName.current && tab === 'builder') {
      focusName.current = false;
      nameRef.current?.focus({ preventScroll: true });
    }
  });

  /* ---------- animated panel transitions ---------- */
  useGSAP(
    () => {
      if (!panelRef.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      gsap.fromTo(panelRef.current, { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: duration.component, ease: ease.out, clearProps: 'transform' });
    },
    { dependencies: [tab] }
  );

  /* ---------- flash messages auto-dismiss ---------- */
  const [visibleFlash, setVisibleFlash] = useState<typeof state.flash>(null);
  useEffect(() => {
    if (!state.flash) return undefined;
    setVisibleFlash(state.flash);
    const t = window.setTimeout(() => setVisibleFlash(null), 2600);
    return () => window.clearTimeout(t);
  }, [state.flash]);

  const selectTab = (next: PlaygroundTab) => {
    setTab(next);
    if (next === 'deliveries') setPreview('tracking');
    else if (preview === 'tracking') setPreview('store');
  };

  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const ids = TABS.map(t => t.id);
    const i = ids.indexOf(tab);
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % ids.length;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + ids.length) % ids.length;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = ids.length - 1;
    if (next === null) return;
    e.preventDefault();
    selectTab(ids[next]);
    tabRefs.current[ids[next]]?.focus();
  };

  const copyUrl = async () => {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(url);
      else {
        const field = document.createElement('textarea');
        field.value = url;
        field.setAttribute('readonly', '');
        field.style.position = 'fixed';
        field.style.opacity = '0';
        document.body.appendChild(field);
        field.select();
        const ok = document.execCommand('copy');
        field.remove();
        if (!ok) throw new Error('copy failed');
      }
      setCopy('done');
    } catch {
      setCopy('error');
    }
    window.setTimeout(() => setCopy('idle'), 2200);
  };

  const productName = (id: string) => state.products.find(p => p.id === id)?.name ?? 'Removed product';

  return (
    <section id="demo" className="playground section" aria-labelledby="demo-title">
      <div className="wrap">
        <div className="section-head section-head--split">
          <div>
            <Reveal className="section-kicker">
              <span className="kicker-num">05</span>
              <span>Live demo</span>
            </Reveal>
            <Reveal as="h2" id="demo-title" className="display">
              Try Nabdew. <em>No account needed.</em>
            </Reveal>
          </div>
          <Reveal as="p" className="lede">
            Name your store, set prices in dinars, receive a test order and follow it to the doorstep. Every tab shares the same store.
          </Reveal>
        </div>

        <div className="demo-banner" role="note">
          <span className="demo-badge">Demo mode</span>
          <span>Everything here runs in your browser with sample data. Nothing is saved, published, charged or sent.</span>
          <button type="button" className="link-btn" onClick={() => dispatch({ type: 'reset' })}>
            <RotateCcw size={13} aria-hidden="true" /> Reset demo
          </button>
        </div>
        {launchNote && (
          <div className="launch-note" role="status">
            <b>Store creation opens at launch.</b> Until then, build a demo store below — this is exactly the flow you’ll use.
            <button type="button" className="link-btn" onClick={() => setLaunchNote(false)} aria-label="Dismiss launch note">
              Dismiss
            </button>
          </div>
        )}

        <div className="pg">
          <div className="pg-app">
            <div className="pg-tabs" role="tablist" aria-label="Demo sections" onKeyDown={onTabKey}>
              {TABS.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  ref={el => {
                    tabRefs.current[id] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`pg-tab-${id}`}
                  aria-selected={tab === id}
                  aria-controls={`pg-panel-${id}`}
                  tabIndex={tab === id ? 0 : -1}
                  onClick={() => selectTab(id)}
                  className={tab === id ? 'is-on' : ''}
                >
                  <Icon size={15} aria-hidden="true" />
                  <span>{label}</span>
                  {id === 'orders' && cartCount > 0 && <i className="tab-badge">{cartCount}</i>}
                </button>
              ))}
            </div>

            <div ref={panelRef} className="pg-panel" role="tabpanel" id={`pg-panel-${tab}`} aria-labelledby={`pg-tab-${tab}`} tabIndex={0}>
              {tab === 'builder' && (
                <div className="pg-builder">
                  <label className="field">
                    <span>Store name</span>
                    <input ref={nameRef} value={state.storeName} maxLength={32} onChange={e => dispatch({ type: 'name', value: e.target.value })} placeholder="Your store" autoComplete="off" />
                  </label>
                  <div className="field">
                    <span id="theme-label">Storefront theme</span>
                    <div className="theme-grid" role="radiogroup" aria-labelledby="theme-label">
                      {THEMES.map(t => (
                        <label key={t.id} className={`theme-opt ${!state.override && state.themeId === t.id ? 'is-on' : ''}`}>
                          <input type="radio" name="pg-theme" checked={!state.override && state.themeId === t.id} onChange={() => dispatch({ type: 'theme', id: t.id })} />
                          <span className="theme-swatch" style={{ background: t.bg, '--a': t.accent } as CSSProperties} aria-hidden="true">
                            <i />
                          </span>
                          <span>{t.label}</span>
                        </label>
                      ))}
                    </div>
                    {state.override && <small className="field-hint">Using the {state.override.name} look from the store showcase.</small>}
                  </div>
                  <fieldset className="field">
                    <legend>Brand colour</legend>
                    <div className="swatches">
                      {ACCENT_SWATCHES.map(c => (
                        <label key={c} className="swatch" style={{ '--c': c } as CSSProperties}>
                          <input type="radio" name="pg-accent" checked={theme.accent === c} onChange={() => dispatch({ type: 'accent', value: c })} disabled={!!state.override} />
                          <span className="sr-only">Brand colour {c}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <div className="field">
                    <span>Your store link</span>
                    <div className="url-row">
                      <Link2 size={15} aria-hidden="true" />
                      <code>{url.replace('https://', '')}</code>
                      <button type="button" className="btn btn--outline btn--xs" onClick={copyUrl}>
                        {copy === 'done' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                        {copy === 'done' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <small className="field-hint" role="status">
                      {copy === 'error' ? 'Clipboard isn’t available in this browser — select the link to copy it.' : 'Sample address for the demo — no store is published.'}
                    </small>
                  </div>
                </div>
              )}

              {tab === 'products' && (
                <div className="pg-products">
                  <ul className="prod-list">
                    {state.products.map(p => (
                      <li key={p.id} className={state.highlight === p.id ? 'is-new' : ''}>
                        <ProductArt kind={p.kind} tone="#EEF1E6" className="prod-thumb" />
                        <div className="prod-main">
                          <b>{p.name}</b>
                          <small>
                            {p.category} · {p.stock === 0 ? <span className="warn">Sold out</span> : `${p.stock} in stock`}
                          </small>
                        </div>
                        <label className="price-field">
                          <span className="sr-only">Price of {p.name} in dinars</span>
                          <input
                            type="number"
                            inputMode="decimal"
                            min={0}
                            max={9999}
                            step={0.5}
                            value={p.price}
                            onChange={e => dispatch({ type: 'price', id: p.id, value: Number(e.target.value) || 0 })}
                          />
                          <span aria-hidden="true">DT</span>
                        </label>
                        <div className="stepper stepper--sm" role="group" aria-label={`Stock for ${p.name}`}>
                          <button type="button" onClick={() => dispatch({ type: 'stock', id: p.id, value: p.stock - 1 })} disabled={p.stock === 0} aria-label={`Decrease stock of ${p.name}`}>
                            <Minus size={14} aria-hidden="true" />
                          </button>
                          <output aria-label={`${p.name} stock`}>{p.stock}</output>
                          <button type="button" onClick={() => dispatch({ type: 'stock', id: p.id, value: p.stock + 1 })} aria-label={`Increase stock of ${p.name}`}>
                            <Plus size={14} aria-hidden="true" />
                          </button>
                        </div>
                        <button type="button" className="icon-btn icon-btn--sm" onClick={() => dispatch({ type: 'removeProduct', id: p.id })} aria-label={`Remove ${p.name}`}>
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                  <button type="button" className="btn btn--outline" onClick={() => dispatch({ type: 'addProduct' })} disabled={state.products.length >= MAX_PRODUCTS}>
                    <Plus size={16} aria-hidden="true" /> Add a sample product
                  </button>
                </div>
              )}

              {tab === 'orders' && (
                <div className="pg-orders">
                  <div className="pg-actions">
                    <ClickSpark sparkColor={['#D5F45B', '#123D32']} sparkCount={9} sparkRadius={24} duration={420} style={{ width: 'auto', height: 'auto', display: 'inline-block' }}>
                      <button type="button" className="btn btn--green" onClick={() => dispatch({ type: 'receiveOrder' })}>
                        <Bell size={16} aria-hidden="true" /> Simulate a new order
                      </button>
                    </ClickSpark>
                    <small>Checkout: cash on delivery · delivery fee {formatTND(7)}</small>
                  </div>
                  <ul className="order-list">
                    {state.orders.map(o => (
                      <li key={o.id} className={state.highlight === o.id ? 'is-new' : ''}>
                        <div className="ol-main">
                          <span className="ol-id">#{o.id}</span>
                          <b>{o.customer}</b>
                          <small>
                            {o.city} · {o.phone}
                          </small>
                          <small className="ol-items">{o.items.map(i => `${i.qty} × ${productName(i.productId)}`).join(', ')}</small>
                        </div>
                        <div className="ol-side">
                          <b>{formatTND(orderTotal(o, state.products, o.total))}</b>
                          <StatusPill status={o.status} />
                          {o.status === 'received' ? (
                            <button type="button" className="btn btn--lime btn--xs" onClick={() => dispatch({ type: 'confirm', id: o.id })}>
                              <Check size={13} aria-hidden="true" /> Confirm
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="link-btn"
                              onClick={() => {
                                dispatch({ type: 'track', id: o.id });
                                selectTab('deliveries');
                              }}
                            >
                              Track <ArrowRight size={12} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {tab === 'deliveries' && (
                <div className="pg-deliveries">
                  {state.orders.filter(o => o.status !== 'received').length === 0 && <p className="empty">Confirm an order in the Orders tab to start a delivery.</p>}
                  <ul className="delivery-list">
                    {state.orders
                      .filter(o => o.status !== 'received')
                      .map(o => {
                        const step = ORDER_STEPS.indexOf(o.status);
                        const next = ORDER_STEPS[step + 1] as OrderStatus | undefined;
                        return (
                          <li key={o.id} className={`${state.trackingId === o.id ? 'is-tracked' : ''} ${state.highlight === o.id ? 'is-new' : ''}`}>
                            <div className="dl-head">
                              <span className="ol-id">#{o.id}</span>
                              <b>{o.customer}</b>
                              <small>{o.city}</small>
                              <StatusPill status={o.status} />
                            </div>
                            <div className="dl-progress" aria-hidden="true">
                              <span style={{ transform: `scaleX(${step / (ORDER_STEPS.length - 1)})` }} />
                            </div>
                            <div className="dl-actions">
                              {next ? (
                                <button type="button" className="btn btn--outline btn--xs" onClick={() => dispatch({ type: 'advance', id: o.id })}>
                                  Mark as {STATUS_LABEL[next].toLowerCase()}
                                </button>
                              ) : (
                                <span className="done-note">
                                  <Check size={13} aria-hidden="true" /> Delivered · cash collected
                                </span>
                              )}
                              <button
                                type="button"
                                className="link-btn"
                                aria-pressed={state.trackingId === o.id && preview === 'tracking'}
                                onClick={() => {
                                  dispatch({ type: 'track', id: o.id });
                                  setPreview('tracking');
                                }}
                              >
                                <Eye size={13} aria-hidden="true" /> Customer view
                              </button>
                            </div>
                          </li>
                        );
                      })}
                  </ul>
                </div>
              )}

              {tab === 'analytics' && (
                <div className="pg-analytics">
                  <div className="kpi-grid">
                    <div className="kpi">
                      <small>Delivered sales</small>
                      <b>
                        <CountUp to={stats.revenue} decimals={0} /> DT
                      </b>
                    </div>
                    <div className="kpi">
                      <small>Orders</small>
                      <b>
                        <CountUp to={stats.orders} />
                      </b>
                    </div>
                    <div className="kpi">
                      <small>Delivered</small>
                      <b>
                        <CountUp to={stats.delivered} />
                      </b>
                    </div>
                    <div className="kpi kpi--lime">
                      <small>Estimated profit</small>
                      <b>
                        <CountUp to={stats.profit} decimals={0} /> DT
                      </b>
                    </div>
                  </div>
                  <label className="field field--range">
                    <span>
                      Assumed product margin <b>{state.margin}%</b>
                    </span>
                    <input type="range" min={5} max={80} value={state.margin} onChange={e => dispatch({ type: 'margin', value: Number(e.target.value) })} style={{ '--fill': `${((state.margin - 5) / 75) * 100}%` } as CSSProperties} />
                    <small className="field-hint">Profit = delivered product sales × margin. Delivery fees excluded.</small>
                  </label>
                  <div className="pipeline">
                    <h4>Orders by status</h4>
                    {stats.byStatus.map(s => (
                      <div className="pipe-row" key={s.status}>
                        <span>{STATUS_LABEL[s.status]}</span>
                        <span className="pipe-bar" aria-hidden="true">
                          <span style={{ transform: `scaleX(${stats.orders ? s.count / stats.orders : 0})` }} />
                        </span>
                        <b>{s.count}</b>
                      </div>
                    ))}
                  </div>
                  <div className="pipeline">
                    <h4>Top products</h4>
                    {stats.top.length === 0 && <p className="empty">Simulate an order to see product performance.</p>}
                    {stats.top.map(([name, value]) => (
                      <div className="pipe-row" key={name}>
                        <span>{name}</span>
                        <span className="pipe-bar pipe-bar--green" aria-hidden="true">
                          <span style={{ transform: `scaleX(${stats.top[0] ? value / stats.top[0][1] : 0})` }} />
                        </span>
                        <b>{formatTNDShort(value)}</b>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          <aside className="pg-preview" aria-label="Live preview">
            <div className="preview-toggle" role="group" aria-label="Preview">
              <button type="button" aria-pressed={preview === 'store'} onClick={() => setPreview('store')}>
                <LayoutDashboard size={14} aria-hidden="true" /> Storefront
              </button>
              <button type="button" aria-pressed={preview === 'tracking'} onClick={() => setPreview('tracking')}>
                <Truck size={14} aria-hidden="true" /> Tracking page
              </button>
            </div>
            <PhoneFrame className="phone--lg">
              {preview === 'store' ? (
                <Storefront
                  key="store"
                  name={state.storeName}
                  products={state.products}
                  theme={theme}
                  heroLine={state.override ? 'Made with care.' : 'Made for slow days.'}
                  cartCount={cartCount}
                  categories={['All', ...Array.from(new Set(state.products.map(p => p.category))).slice(0, 3)]}
                />
              ) : tracked ? (
                <div className="tracking-page" key="track">
                  <div className="tp-head">
                    <b>{state.storeName || 'Your store'}</b>
                    <small>Order tracking</small>
                  </div>
                  <TrackingCard status={tracked.status} orderId={tracked.id} store={state.storeName || 'Your store'} total={orderTotal(tracked, state.products, tracked.total)} city={tracked.city} />
                  <div className="tp-items">
                    {tracked.items.map(i => (
                      <span key={i.productId}>
                        {i.qty} × {productName(i.productId)}
                      </span>
                    ))}
                  </div>
                  <small className="tp-foot">Pay {formatTND(orderTotal(tracked, state.products, tracked.total))} in cash when your parcel arrives.</small>
                </div>
              ) : (
                <p className="empty">No orders yet.</p>
              )}
            </PhoneFrame>
            <div className={`pg-flash ${visibleFlash ? 'is-on' : ''} ${visibleFlash?.tone === 'warn' ? 'is-warn' : ''}`} role="status" aria-live="polite">
              {visibleFlash?.text}
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
