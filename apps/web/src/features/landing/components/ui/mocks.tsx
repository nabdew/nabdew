import type { CSSProperties, ReactNode } from 'react';
import { ProductArt } from './ProductArt';
import { formatTND, formatTNDShort } from '../../lib/format';
import { ORDER_STEPS, STATUS_LABEL, STATUS_SHORT, type OrderStatus, type ProductKind, type StoreTheme } from '../../lib/demo-data';
import { Banknote, Bell, Check, LayoutDashboard, MapPin, Package, Search, ShoppingBag, TrendingUp, Truck } from './icons';

/* ------------------------------------------------------------------ */
/* Storefront                                                          */
/* ------------------------------------------------------------------ */

export type StoreThemeVars = Omit<StoreTheme, 'id' | 'label'>;

export const DEFAULT_THEME: StoreThemeVars = {
  bg: '#F7F8F0',
  surface: '#FFFFFF',
  ink: '#142821',
  accent: '#123D32',
  accentInk: '#F7F8F0',
  radius: 14,
  display: 'sans'
};

export function themeStyle(theme: StoreThemeVars): CSSProperties {
  return {
    '--sf-bg': theme.bg,
    '--sf-surface': theme.surface,
    '--sf-ink': theme.ink,
    '--sf-accent': theme.accent,
    '--sf-accent-ink': theme.accentInk,
    '--sf-radius': `${Math.min(theme.radius, 22)}px`,
    '--sf-pill': `${theme.radius}px`
  } as CSSProperties;
}

export interface StorefrontProduct {
  id?: string;
  name: string;
  price: number;
  kind: ProductKind;
  stock?: number;
}

interface StorefrontProps {
  name: string;
  products: StorefrontProduct[];
  theme?: StoreThemeVars;
  heroLine?: string;
  categories?: string[];
  cartCount?: number;
  compact?: boolean;
  className?: string;
  /** Show the cash-on-delivery checkout strip. */
  checkout?: boolean;
}

export function Storefront({
  name,
  products,
  theme = DEFAULT_THEME,
  heroLine = 'Made for slow days.',
  categories = ['All', 'New', 'Bestsellers', 'Gifts'],
  cartCount = 0,
  compact = false,
  checkout = true,
  className = ''
}: StorefrontProps) {
  const lead = products[0];
  const grid = products.slice(0, compact ? 2 : 4);
  return (
    <div className={`sf ${compact ? 'sf--compact' : ''} ${theme.display === 'serif' ? 'sf--serif' : ''} ${className}`} style={themeStyle(theme)}>
      <div className="sf-top" data-piece="brand">
        <span className="sf-logo" aria-hidden="true">
          {(name.trim()[0] || 'N').toUpperCase()}
        </span>
        <b className="sf-name">{name.trim() || 'Your store'}</b>
        <span className="sf-icons" aria-hidden="true">
          <Search size={13} />
          <span className="sf-cart">
            <ShoppingBag size={13} />
            {cartCount > 0 && <i>{cartCount}</i>}
          </span>
        </span>
      </div>
      {lead && (
        <div className="sf-hero" data-piece="banner">
          <div>
            <small>NEW COLLECTION</small>
            <strong>{heroLine}</strong>
            <span className="sf-btn">Shop now</span>
          </div>
          <ProductArt kind={lead.kind} tone="transparent" />
        </div>
      )}
      <div className="sf-cats" data-piece="categories">
        {categories.map((c, i) => (
          <span key={c} className={i === 0 ? 'on' : ''}>
            {c}
          </span>
        ))}
      </div>
      <div className="sf-grid">
        {grid.map((p, i) => (
          <div className="sf-card" data-piece="product" key={p.id ?? `${p.name}-${i}`}>
            <ProductArt kind={p.kind} tone="var(--sf-tile)" />
            <span className="sf-card-name">{p.name}</span>
            <span className="sf-card-row">
              <b data-piece="price">{formatTND(p.price)}</b>
              <span className="sf-add" data-piece="control" aria-hidden="true">
                +
              </span>
            </span>
            {typeof p.stock === 'number' && p.stock <= 0 && <span className="sf-soldout">Sold out</span>}
          </div>
        ))}
      </div>
      {checkout && (
        <div className="sf-checkout" data-piece="control">
          <Banknote size={14} aria-hidden="true" />
          <span>Cash on delivery</span>
          <b>Order now</b>
        </div>
      )}
    </div>
  );
}

export function PhoneFrame({ children, className = '', label }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <div className={`phone ${className}`} aria-label={label} role={label ? 'img' : undefined}>
      <div className="phone-notch" aria-hidden="true" />
      <div className="phone-screen">{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Status + tracking                                                   */
/* ------------------------------------------------------------------ */

export function StatusPill({ status }: { status: OrderStatus }) {
  return <span className={`pill pill--${status}`}>{STATUS_SHORT[status]}</span>;
}

const TRACK_HEADLINE: Record<OrderStatus, string> = {
  received: 'We got your order.',
  confirmed: 'Order confirmed.',
  prepared: 'Packed and ready.',
  shipped: 'On its way to you.',
  delivered: 'Delivered. Enjoy!'
};

export function TrackingCard({
  status,
  orderId = '1042',
  store = 'Dar Studio',
  total = 70.5,
  city = 'Ariana',
  compact = false,
  className = ''
}: {
  status: OrderStatus;
  orderId?: string;
  store?: string;
  total?: number;
  city?: string;
  compact?: boolean;
  className?: string;
}) {
  const index = ORDER_STEPS.indexOf(status);
  return (
    <div className={`track ${compact ? 'track--compact' : ''} ${className}`}>
      <div className="track-head">
        <span className="track-ico" aria-hidden="true">
          <Truck size={16} />
        </span>
        <div>
          <b>Order #{orderId}</b>
          <small>
            {store} · {formatTND(total)}
          </small>
        </div>
        <span className={`track-live ${status === 'delivered' ? 'done' : ''}`} aria-hidden="true" />
      </div>
      <p className="track-title" aria-live="polite">
        {TRACK_HEADLINE[status]}
      </p>
      <ol className="track-steps" style={{ '--progress': index / (ORDER_STEPS.length - 1) } as CSSProperties}>
        {ORDER_STEPS.map((s, i) => (
          <li key={s} className={i < index ? 'done' : i === index ? 'now' : ''} data-step={s}>
            <span aria-hidden="true">{i <= index ? <Check size={10} strokeWidth={3} /> : null}</span>
            <small>{compact ? STATUS_SHORT[s] : STATUS_LABEL[s]}</small>
          </li>
        ))}
      </ol>
      {!compact && (
        <div className="track-foot">
          <MapPin size={13} aria-hidden="true" /> Delivering to {city} · Cash on delivery
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Charts                                                              */
/* ------------------------------------------------------------------ */

/** Smooth area chart from a numeric series (viewBox 0 0 300 100). */
export function areaPath(series: readonly number[], w = 300, h = 100, pad = 8) {
  const max = Math.max(...series) * 1.12 || 1;
  const pts = series.map((v, i) => [(i / (series.length - 1)) * w, h - pad - (v / max) * (h - pad * 2)] as const);
  let line = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const cx = (x0 + x1) / 2;
    line += ` C${cx.toFixed(1)} ${y0.toFixed(1)} ${cx.toFixed(1)} ${y1.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  }
  return { line, area: `${line} L${w} ${h} L0 ${h}Z`, last: pts[pts.length - 1] };
}

export function SalesChart({ series, id, className = '' }: { series: readonly number[]; id: string; className?: string }) {
  const { line, area, last } = areaPath(series);
  return (
    <svg viewBox="0 0 300 100" preserveAspectRatio="none" className={`chart ${className}`} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`grad-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#D5F45B" stopOpacity=".55" />
          <stop offset="100%" stopColor="#D5F45B" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[25, 50, 75].map(y => (
        <path key={y} d={`M0 ${y}H300`} className="chart-grid" vectorEffect="non-scaling-stroke" />
      ))}
      <path d={area} fill={`url(#grad-${id})`} className="chart-area" />
      <path d={line} className="chart-line" pathLength={1} vectorEffect="non-scaling-stroke" />
      <circle cx={last[0]} cy={last[1]} r="3.5" className="chart-dot" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Merchant dashboard                                                  */
/* ------------------------------------------------------------------ */

export interface DashOrderRow {
  id: string;
  customer: string;
  total: number;
  status: OrderStatus;
}

export function DashboardMock({
  store = 'Dar Studio',
  merchant = 'Amira',
  orders,
  stats = { orders: 48, revenue: 2140 },
  series = [6, 9, 5, 8, 7, 11, 12],
  chartId,
  className = '',
  children
}: {
  store?: string;
  merchant?: string;
  orders: DashOrderRow[];
  stats?: { orders: number; revenue: number };
  series?: readonly number[];
  chartId: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={`dash ${className}`}>
      <aside className="dash-side" aria-hidden="true">
        <img src="/brand/symbol-primary.svg" alt="" width={22} height={17} className="dash-mark" />
        <span className="on">
          <LayoutDashboard size={14} />
        </span>
        <span>
          <ShoppingBag size={14} />
        </span>
        <span>
          <Package size={14} />
        </span>
        <span>
          <Truck size={14} />
        </span>
        <span>
          <TrendingUp size={14} />
        </span>
      </aside>
      <div className="dash-main">
        <div className="dash-top">
          <div>
            <small>{store} · Overview</small>
            <b>Good morning, {merchant}</b>
          </div>
          <span className="dash-bell" aria-hidden="true">
            <Bell size={13} />
            <i />
          </span>
        </div>
        <div className="dash-stats">
          <div data-piece="stat">
            <small>Orders</small>
            <b data-count={stats.orders}>{stats.orders}</b>
            <em>this week</em>
          </div>
          <div data-piece="stat">
            <small>Delivered sales</small>
            <b data-count={stats.revenue} data-suffix=" DT">
              {formatTNDShort(stats.revenue)}
            </b>
            <em>cash collected</em>
          </div>
        </div>
        <div className="dash-chart" data-piece="chart">
          <div>
            <b>Order activity</b>
            <small>7 days</small>
          </div>
          <SalesChart series={series} id={chartId} />
        </div>
        <div className="dash-orders">
          <div className="dash-orders-head">
            <b>Recent orders</b>
            <small>View all</small>
          </div>
          {orders.map(o => (
            <div className="dash-row" key={o.id} data-piece="order" data-order={o.id}>
              <span>#{o.id}</span>
              <span>{o.customer}</span>
              <span>{formatTNDShort(o.total)}</span>
              <StatusPill status={o.status} />
            </div>
          ))}
        </div>
        {children}
      </div>
    </div>
  );
}

export function OrderToast({ title = 'New order received', detail, className = '' }: { title?: string; detail: string; className?: string }) {
  return (
    <div className={`toast ${className}`}>
      <span className="toast-ico" aria-hidden="true">
        <ShoppingBag size={15} />
      </span>
      <div>
        <b>{title}</b>
        <small>{detail}</small>
      </div>
      <span className="toast-plus" aria-hidden="true">
        +1
      </span>
    </div>
  );
}
