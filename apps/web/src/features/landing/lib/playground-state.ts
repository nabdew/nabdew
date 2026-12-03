import {
  DELIVERY_FEE,
  DEMO_CUSTOMERS,
  INITIAL_ORDERS,
  INITIAL_PRODUCTS,
  ORDER_STEPS,
  PRODUCT_TEMPLATES,
  THEMES,
  type DemoOrder,
  type DemoProduct,
  type OrderStatus
} from './demo-data';
import type { DemoThemeOverride } from './demo-events';
import { clamp } from './format';

/**
 * Shared, in-memory state for the live playground. Every tab reads from and writes to this one
 * reducer, so an action in one panel (e.g. a new order) is immediately reflected in the others
 * (stock, deliveries, analytics, storefront preview). Nothing is persisted or sent anywhere.
 */
export interface PlaygroundState {
  storeName: string;
  themeId: string;
  accent: string | null;
  override: DemoThemeOverride | null;
  products: DemoProduct[];
  orders: DemoOrder[];
  nextTemplate: number;
  nextOrder: number;
  nextCustomer: number;
  trackingId: string | null;
  margin: number;
  flash: { id: number; text: string; tone: 'ok' | 'warn' } | null;
  highlight: string | null;
}

export type PlaygroundAction =
  | { type: 'name'; value: string }
  | { type: 'theme'; id: string }
  | { type: 'accent'; value: string | null }
  | { type: 'override'; theme: DemoThemeOverride }
  | { type: 'addProduct' }
  | { type: 'removeProduct'; id: string }
  | { type: 'price'; id: string; value: number }
  | { type: 'stock'; id: string; value: number }
  | { type: 'receiveOrder' }
  | { type: 'confirm'; id: string }
  | { type: 'advance'; id: string }
  | { type: 'track'; id: string }
  | { type: 'margin'; value: number }
  | { type: 'flash'; text: string; tone?: 'ok' | 'warn' }
  | { type: 'reset' };

export const MAX_PRODUCTS = 8;

export function initialPlayground(): PlaygroundState {
  return {
    storeName: 'Dar Studio',
    themeId: THEMES[0].id,
    accent: null,
    override: null,
    products: INITIAL_PRODUCTS.map(p => ({ ...p })),
    orders: INITIAL_ORDERS.map(o => ({ ...o, items: o.items.map(i => ({ ...i })) })),
    nextTemplate: 0,
    nextOrder: 1043,
    nextCustomer: 2,
    trackingId: INITIAL_ORDERS[0].id,
    margin: 35,
    flash: null,
    highlight: null
  };
}

let flashId = 0;
const flash = (text: string, tone: 'ok' | 'warn' = 'ok') => ({ id: ++flashId, text, tone });

export function orderTotal(order: Pick<DemoOrder, 'items'>, products: DemoProduct[], fallback = 0) {
  const sum = order.items.reduce((acc, item) => {
    const product = products.find(p => p.id === item.productId);
    return acc + (product ? product.price * item.qty : 0);
  }, 0);
  return sum ? sum + DELIVERY_FEE : fallback;
}

export function playgroundReducer(state: PlaygroundState, action: PlaygroundAction): PlaygroundState {
  switch (action.type) {
    case 'name':
      return { ...state, storeName: action.value.slice(0, 32) };
    case 'theme':
      return { ...state, themeId: action.id, override: null, accent: null, flash: flash(`Theme switched to ${THEMES.find(t => t.id === action.id)?.label ?? action.id}`) };
    case 'accent':
      return { ...state, accent: action.value };
    case 'override':
      return { ...state, override: action.theme, accent: null, flash: flash(`Applied the ${action.theme.name} look`) };
    case 'addProduct': {
      if (state.products.length >= MAX_PRODUCTS) return { ...state, flash: flash(`The demo holds up to ${MAX_PRODUCTS} products`, 'warn') };
      const template = PRODUCT_TEMPLATES[state.nextTemplate % PRODUCT_TEMPLATES.length];
      const id = `added-${state.nextTemplate + 1}`;
      return {
        ...state,
        products: [...state.products, { ...template, id }],
        nextTemplate: state.nextTemplate + 1,
        highlight: id,
        flash: flash(`Added “${template.name}”`)
      };
    }
    case 'removeProduct': {
      const product = state.products.find(p => p.id === action.id);
      if (!product) return state;
      if (state.products.length <= 1) return { ...state, flash: flash('Keep at least one product in the store', 'warn') };
      return { ...state, products: state.products.filter(p => p.id !== action.id), flash: flash(`Removed “${product.name}”`) };
    }
    case 'price':
      return { ...state, products: state.products.map(p => (p.id === action.id ? { ...p, price: clamp(Math.round(action.value * 1000) / 1000, 0, 9999) } : p)) };
    case 'stock':
      return { ...state, products: state.products.map(p => (p.id === action.id ? { ...p, stock: clamp(Math.round(action.value), 0, 999) } : p)) };
    case 'receiveOrder': {
      const available = state.products.filter(p => p.stock > 0);
      if (!available.length) return { ...state, flash: flash('Everything is sold out — add stock to receive orders', 'warn') };
      const customer = DEMO_CUSTOMERS[state.nextCustomer % DEMO_CUSTOMERS.length];
      const first = available[state.nextOrder % available.length];
      const second = available.length > 2 && state.nextOrder % 2 === 0 ? available[(state.nextOrder + 1) % available.length] : null;
      const items = [{ productId: first.id, qty: 1 }, ...(second && second.id !== first.id ? [{ productId: second.id, qty: 1 }] : [])];
      const id = String(state.nextOrder);
      const order: DemoOrder = {
        id,
        customer: customer.name,
        city: customer.city,
        phone: customer.phone,
        items,
        total: orderTotal({ items }, state.products),
        status: 'received',
        payment: 'Cash on delivery'
      };
      // Reserve stock for the new order.
      const products = state.products.map(p => {
        const line = items.find(i => i.productId === p.id);
        return line ? { ...p, stock: Math.max(0, p.stock - line.qty) } : p;
      });
      return {
        ...state,
        products,
        orders: [order, ...state.orders],
        nextOrder: state.nextOrder + 1,
        nextCustomer: state.nextCustomer + 1,
        highlight: id,
        flash: flash(`New order #${id} from ${customer.name}`)
      };
    }
    case 'confirm':
      return {
        ...state,
        orders: state.orders.map(o => (o.id === action.id && o.status === 'received' ? { ...o, status: 'confirmed' } : o)),
        highlight: action.id,
        flash: flash(`Order #${action.id} confirmed — customer notified (simulated)`)
      };
    case 'advance': {
      const order = state.orders.find(o => o.id === action.id);
      if (!order) return state;
      const index = ORDER_STEPS.indexOf(order.status);
      if (index >= ORDER_STEPS.length - 1) return state;
      const next: OrderStatus = ORDER_STEPS[index + 1];
      return {
        ...state,
        orders: state.orders.map(o => (o.id === action.id ? { ...o, status: next } : o)),
        trackingId: action.id,
        highlight: action.id,
        flash: flash(`Order #${action.id} is now ${next}`)
      };
    }
    case 'track':
      return { ...state, trackingId: action.id };
    case 'margin':
      return { ...state, margin: clamp(Math.round(action.value), 5, 80) };
    case 'flash':
      return { ...state, flash: flash(action.text, action.tone) };
    case 'reset':
      return { ...initialPlayground(), flash: flash('Demo reset') };
    default:
      return state;
  }
}

export function analytics(state: PlaygroundState) {
  const delivered = state.orders.filter(o => o.status === 'delivered');
  const revenue = delivered.reduce((a, o) => a + o.total, 0);
  const pipeline = state.orders.filter(o => o.status !== 'delivered').reduce((a, o) => a + o.total, 0);
  const byStatus = ORDER_STEPS.map(s => ({ status: s, count: state.orders.filter(o => o.status === s).length }));
  const sales = new Map<string, number>();
  state.orders.forEach(o =>
    o.items.forEach(i => {
      const p = state.products.find(x => x.id === i.productId);
      if (p) sales.set(p.name, (sales.get(p.name) ?? 0) + p.price * i.qty);
    })
  );
  const top = [...sales.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const productRevenue = Math.max(0, revenue - delivered.length * DELIVERY_FEE);
  return {
    orders: state.orders.length,
    delivered: delivered.length,
    revenue,
    pipeline,
    profit: (productRevenue * state.margin) / 100,
    byStatus,
    top
  };
}
