import { Storefront, StatusPill, SalesChart } from '../ui/mocks';
import { ProductArt } from '../ui/ProductArt';
import { INITIAL_PRODUCTS, ORDER_STEPS, STATUS_LABEL } from '../../lib/demo-data';
import { formatTND, formatTNDShort } from '../../lib/format';
import { Bell, Check, MapPin, MessageCircle, Package, ShoppingBag, Store, Truck } from '../ui/icons';

/** Chapter 01 — a storefront assembling itself, piece by piece. */
export function SceneCreate() {
  return (
    <div className="scene scene--create">
      <div className="browser">
        <div className="browser-bar">
          <span className="dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className="browser-url">darstudio.nabdew.com</span>
        </div>
        <Storefront name="Dar Studio" products={INITIAL_PRODUCTS} heroLine="Woven by hand, in Tunisia." categories={['All', 'Home', 'Bags', 'Care']} />
      </div>
    </div>
  );
}

/** Chapter 02 — an incoming order, stock update, confirmation and customer notification. */
export function SceneSell() {
  return (
    <div className="scene scene--sell">
      <div className="panel">
        <div className="panel-head">
          <span className="panel-title">
            <ShoppingBag size={15} aria-hidden="true" /> Orders
          </span>
          <span className="panel-sub">Dar Studio</span>
        </div>
        <div className="sell-toast" data-sell="toast">
          <span className="ico">
            <Bell size={14} aria-hidden="true" />
          </span>
          <div>
            <b>New order #1043</b>
            <small>Sarra K. · Sousse · {formatTND(64)}</small>
          </div>
        </div>
        <div className="sell-rows">
          <div className="sell-row sell-row--new" data-sell="row">
            <span>#1043</span>
            <span>Sarra K.</span>
            <span>{formatTNDShort(64)}</span>
            <span className="pill-swap">
              <span data-sell="pill-new">
                <StatusPill status="received" />
              </span>
              <span data-sell="pill-confirmed">
                <StatusPill status="confirmed" />
              </span>
            </span>
          </div>
          <div className="sell-row">
            <span>#1042</span>
            <span>Yasmine B.</span>
            <span>{formatTNDShort(70.5)}</span>
            <StatusPill status="shipped" />
          </div>
          <div className="sell-row">
            <span>#1041</span>
            <span>Ahmed M.</span>
            <span>{formatTNDShort(46)}</span>
            <StatusPill status="delivered" />
          </div>
        </div>
        <div className="sell-inventory" data-sell="inventory">
          <ProductArt kind="fouta" tone="#EEF1E6" />
          <div>
            <b>Handwoven fouta</b>
            <small>Inventory updated</small>
          </div>
          <span className="stock">
            <span className="stock-num" data-sell="stock" data-from="14" data-to="13">
              13
            </span>{' '}
            in stock
          </span>
        </div>
        <span className="sell-confirm" data-sell="confirm" aria-hidden="true">
          <Check size={14} /> Order confirmed
        </span>
      </div>
      <div className="sell-notify" data-sell="notify">
        <span className="ico">
          <MessageCircle size={13} aria-hidden="true" />
        </span>
        <div>
          <small>Message to Sarra K.</small>
          <p>Your order #1043 from Dar Studio is confirmed. We’ll let you know when it ships.</p>
        </div>
      </div>
    </div>
  );
}

/** Chapter 03 — the delivery lifecycle with a parcel travelling its route. */
export function SceneDeliver() {
  return (
    <div className="scene scene--deliver">
      <div className="panel">
        <div className="panel-head">
          <span className="panel-title">
            <Truck size={15} aria-hidden="true" /> Delivery · #1043
          </span>
          <span className="panel-sub">Cash on delivery · {formatTND(64)}</span>
        </div>
        <div className="route">
          <svg viewBox="0 0 400 150" className="route-svg" aria-hidden="true">
            <path d="M20 118 C 90 120, 110 40, 190 52 S 300 120, 380 34" className="route-base" />
            <path id="route-path" d="M20 118 C 90 120, 110 40, 190 52 S 300 120, 380 34" className="route-line" pathLength={1} data-deliver="route" />
            <g data-deliver="parcel" transform="translate(380 34)">
              <rect x="-11" y="-9" width="22" height="18" rx="4" className="parcel" />
              <path d="M-11 -2h22M0 -9v18" className="parcel-tape" />
            </g>
          </svg>
          <span className="route-pin route-pin--from">
            <Store size={12} aria-hidden="true" /> Tunis
          </span>
          <span className="route-pin route-pin--to">
            <MapPin size={12} aria-hidden="true" /> Sousse
          </span>
        </div>
        <div className="deliver-track">
        <span className="deliver-bar" aria-hidden="true">
          <span data-deliver="bar" />
        </span>
        <ol className="deliver-steps">
          {ORDER_STEPS.map(s => (
            <li key={s} data-deliver="step">
              <span className="dot" aria-hidden="true">
                <Check size={10} strokeWidth={3} />
              </span>
              <small>{STATUS_LABEL[s]}</small>
            </li>
          ))}
        </ol>
        </div>
      </div>
      <div className="deliver-phone" data-deliver="tracking">
        <small>Customer tracking page</small>
        <b>Out for delivery</b>
        <span>
          <Package size={12} aria-hidden="true" /> Arriving today in Sousse
        </span>
      </div>
    </div>
  );
}

const PERFORMANCE = [
  { name: 'Handwoven fouta', share: 0.86, kind: 'fouta' as const },
  { name: 'Palm-leaf tote', share: 0.64, kind: 'tote' as const },
  { name: 'Jasmine candle', share: 0.41, kind: 'candle' as const }
];

/** Chapter 04 — business analytics with counters, chart and product performance. */
export function SceneGrow() {
  return (
    <div className="scene scene--grow">
      <div className="panel">
        <div className="panel-head">
          <span className="panel-title">Insights · last 30 days</span>
          <span className="panel-sub">Illustrative data</span>
        </div>
        <div className="kpis">
          <div className="kpi">
            <small>Delivered sales</small>
            <b>
              <span data-grow="count" data-value="8420">
                8 420
              </span>{' '}
              DT
            </b>
          </div>
          <div className="kpi">
            <small>Delivered orders</small>
            <b>
              <span data-grow="count" data-value="163">
                163
              </span>
            </b>
          </div>
          <div className="kpi kpi--lime">
            <small>Estimated profit</small>
            <b>
              <span data-grow="count" data-value="2960">
                2 960
              </span>{' '}
              DT
            </b>
          </div>
        </div>
        <div className="grow-chart" data-grow="chart">
          <SalesChart series={[28, 34, 31, 39, 42, 47, 51]} id="story-grow" />
        </div>
        <div className="perf">
          {PERFORMANCE.map(p => (
            <div className="perf-row" key={p.name}>
              <ProductArt kind={p.kind} tone="#EEF1E6" />
              <span>{p.name}</span>
              <span className="perf-bar">
                <span data-grow="bar" style={{ transform: `scaleX(${p.share})` }} data-share={p.share} />
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
