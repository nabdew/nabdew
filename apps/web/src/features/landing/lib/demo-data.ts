/**
 * Demonstration data only. None of these stores, people, orders or figures are real Nabdew
 * customers or platform statistics — every surface that renders them says so.
 */

export type ProductKind =
  | 'tote'
  | 'cup'
  | 'fouta'
  | 'soap'
  | 'candle'
  | 'bracelet'
  | 'bowl'
  | 'serum'
  | 'lamp'
  | 'cushion'
  | 'earbuds'
  | 'case'
  | 'dress'
  | 'earrings';

export interface DemoProduct {
  id: string;
  name: string;
  price: number;
  stock: number;
  kind: ProductKind;
  category: string;
}

export const ORDER_STEPS = ['received', 'confirmed', 'prepared', 'shipped', 'delivered'] as const;
export type OrderStatus = (typeof ORDER_STEPS)[number];

export const STATUS_LABEL: Record<OrderStatus, string> = {
  received: 'Order received',
  confirmed: 'Confirmed',
  prepared: 'Prepared',
  shipped: 'Shipped',
  delivered: 'Delivered'
};

export const STATUS_SHORT: Record<OrderStatus, string> = {
  received: 'New',
  confirmed: 'Confirmed',
  prepared: 'Prepared',
  shipped: 'Shipped',
  delivered: 'Delivered'
};

export interface DemoOrder {
  id: string;
  customer: string;
  city: string;
  phone: string;
  items: { productId: string; qty: number }[];
  total: number;
  status: OrderStatus;
  payment: 'Cash on delivery';
}

export const DELIVERY_FEE = 7;

export const GOVERNORATES = ['Tunis', 'Ariana', 'Sfax', 'Sousse', 'Nabeul', 'Bizerte', 'Monastir', 'Gabès'];

export const DEMO_CUSTOMERS = [
  { name: 'Yasmine B.', city: 'Ariana', phone: '+216 •• ••• 903' },
  { name: 'Ahmed M.', city: 'Sfax', phone: '+216 •• ••• 552' },
  { name: 'Sarra K.', city: 'Sousse', phone: '+216 •• ••• 044' },
  { name: 'Mehdi T.', city: 'Tunis', phone: '+216 •• ••• 117' },
  { name: 'Ines H.', city: 'Nabeul', phone: '+216 •• ••• 871' },
  { name: 'Omar L.', city: 'Bizerte', phone: '+216 •• ••• 628' }
];

export const INITIAL_PRODUCTS: DemoProduct[] = [
  { id: 'p1', name: 'Handwoven fouta', price: 45, stock: 14, kind: 'fouta', category: 'Home' },
  { id: 'p2', name: 'Palm-leaf tote', price: 39, stock: 8, kind: 'tote', category: 'Bags' },
  { id: 'p3', name: 'Jasmine candle', price: 28, stock: 22, kind: 'candle', category: 'Home' },
  { id: 'p4', name: 'Olive-oil soap set', price: 18.5, stock: 4, kind: 'soap', category: 'Care' }
];

/** Products a visitor can add in the playground, one at a time. */
export const PRODUCT_TEMPLATES: Omit<DemoProduct, 'id'>[] = [
  { name: 'Nabeul ceramic bowl', price: 32, stock: 10, kind: 'bowl', category: 'Home' },
  { name: 'Silver khamsa bracelet', price: 65, stock: 6, kind: 'bracelet', category: 'Jewelry' },
  { name: 'Ceramic coffee cup', price: 24, stock: 18, kind: 'cup', category: 'Home' },
  { name: 'Linen cushion cover', price: 36, stock: 9, kind: 'cushion', category: 'Home' }
];

export const INITIAL_ORDERS: DemoOrder[] = [
  {
    id: '1042',
    customer: 'Yasmine B.',
    city: 'Ariana',
    phone: '+216 •• ••• 903',
    items: [
      { productId: 'p1', qty: 1 },
      { productId: 'p4', qty: 1 }
    ],
    total: 45 + 18.5 + DELIVERY_FEE,
    status: 'shipped',
    payment: 'Cash on delivery'
  },
  {
    id: '1041',
    customer: 'Ahmed M.',
    city: 'Sfax',
    phone: '+216 •• ••• 552',
    items: [{ productId: 'p2', qty: 1 }],
    total: 39 + DELIVERY_FEE,
    status: 'delivered',
    payment: 'Cash on delivery'
  }
];

export interface StoreTheme {
  id: string;
  label: string;
  bg: string;
  surface: string;
  ink: string;
  accent: string;
  accentInk: string;
  radius: number;
  display: 'sans' | 'serif';
}

/** Storefront themes for the playground's builder. */
export const THEMES: StoreTheme[] = [
  { id: 'canvas', label: 'Canvas', bg: '#F7F8F0', surface: '#FFFFFF', ink: '#142821', accent: '#123D32', accentInk: '#F7F8F0', radius: 14, display: 'sans' },
  { id: 'souk', label: 'Souk', bg: '#F6EEE4', surface: '#FFFBF6', ink: '#3A2418', accent: '#C96A47', accentInk: '#FFF7EE', radius: 6, display: 'serif' },
  { id: 'night', label: 'Night', bg: '#142821', surface: '#1D362D', ink: '#F1F4E6', accent: '#D5F45B', accentInk: '#142821', radius: 18, display: 'sans' },
  { id: 'sidi', label: 'Sidi Bou', bg: '#EEF3F8', surface: '#FFFFFF', ink: '#10263F', accent: '#2455A2', accentInk: '#FFFFFF', radius: 999, display: 'sans' }
];

export const ACCENT_SWATCHES = ['#123D32', '#C96A47', '#2455A2', '#7A4A9E', '#B4882B', '#D5F45B'];

export interface ShowcaseStore {
  id: string;
  name: string;
  category: string;
  city: string;
  tagline: string;
  heroLine: string;
  theme: Omit<StoreTheme, 'id' | 'label'>;
  products: { name: string; price: number; kind: ProductKind }[];
}

export const SHOWCASE_STORES: ShowcaseStore[] = [
  {
    id: 'lina',
    name: 'Lina Atelier',
    category: 'Fashion',
    city: 'Tunis',
    tagline: 'Linen pieces cut in small batches.',
    heroLine: 'Summer, slowly.',
    theme: { bg: '#F4EDE4', surface: '#FFFAF3', ink: '#33231A', accent: '#C96A47', accentInk: '#FFF7EE', radius: 4, display: 'serif' },
    products: [
      { name: 'Linen wrap dress', price: 119, kind: 'dress' },
      { name: 'Market tote', price: 42, kind: 'tote' },
      { name: 'Drop earrings', price: 38, kind: 'earrings' }
    ]
  },
  {
    id: 'fouta',
    name: 'Dar Fouta',
    category: 'Handmade',
    city: 'Mahdia',
    tagline: 'Handwoven on traditional looms.',
    heroLine: 'Woven by hand.',
    theme: { bg: '#E6EEE4', surface: '#F8FBF5', ink: '#123D32', accent: '#123D32', accentInk: '#F7F8F0', radius: 14, display: 'sans' },
    products: [
      { name: 'Striped fouta', price: 45, kind: 'fouta' },
      { name: 'Linen cushion', price: 36, kind: 'cushion' },
      { name: 'Palm-leaf tote', price: 39, kind: 'tote' }
    ]
  },
  {
    id: 'khamsa',
    name: 'Khamsa & Co.',
    category: 'Jewelry',
    city: 'Sousse',
    tagline: 'Sterling silver, finished by hand.',
    heroLine: 'Small things, kept forever.',
    theme: { bg: '#161B1A', surface: '#212827', ink: '#EFEDE6', accent: '#D9B56A', accentInk: '#161B1A', radius: 2, display: 'serif' },
    products: [
      { name: 'Khamsa bracelet', price: 65, kind: 'bracelet' },
      { name: 'Hoop earrings', price: 54, kind: 'earrings' },
      { name: 'Gift pouch', price: 12, kind: 'tote' }
    ]
  },
  {
    id: 'zitouna',
    name: 'Zitouna Naturals',
    category: 'Cosmetics',
    city: 'Sfax',
    tagline: 'Olive-oil skincare from local groves.',
    heroLine: 'Rooted in olive groves.',
    theme: { bg: '#F1F2E2', surface: '#FFFFFA', ink: '#2C3317', accent: '#6E7B2F', accentInk: '#FFFFF4', radius: 22, display: 'sans' },
    products: [
      { name: 'Olive-oil soap', price: 18.5, kind: 'soap' },
      { name: 'Face serum', price: 49, kind: 'serum' },
      { name: 'Jasmine candle', price: 28, kind: 'candle' }
    ]
  },
  {
    id: 'bayt',
    name: 'Bayt Nabeul',
    category: 'Home decoration',
    city: 'Nabeul',
    tagline: 'Hand-painted ceramics and lighting.',
    heroLine: 'Colour for every table.',
    theme: { bg: '#EAF0F7', surface: '#FFFFFF', ink: '#10263F', accent: '#2455A2', accentInk: '#FFFFFF', radius: 999, display: 'sans' },
    products: [
      { name: 'Painted bowl', price: 32, kind: 'bowl' },
      { name: 'Brass lamp', price: 89, kind: 'lamp' },
      { name: 'Coffee cup', price: 24, kind: 'cup' }
    ]
  },
  {
    id: 'plug',
    name: 'Plug & Go',
    category: 'Electronics accessories',
    city: 'Ariana',
    tagline: 'Everyday tech accessories, delivered fast.',
    heroLine: 'Charged for the day.',
    theme: { bg: '#0F1A16', surface: '#18261F', ink: '#E9F1E4', accent: '#D5F45B', accentInk: '#0F1A16', radius: 12, display: 'sans' },
    products: [
      { name: 'Wireless earbuds', price: 79, kind: 'earbuds' },
      { name: 'Silicone case', price: 25, kind: 'case' },
      { name: 'Travel pouch', price: 19, kind: 'tote' }
    ]
  }
];

/** Sample analytics series (illustrative). */
export const ANALYTICS = {
  '7d': { label: '7 days', orders: 48, delivered: 41, revenue: 2140, profit: 760, series: [6, 9, 5, 8, 7, 11, 12] },
  '30d': { label: '30 days', orders: 186, delivered: 163, revenue: 8420, profit: 2960, series: [28, 34, 31, 39, 42, 47, 51] },
  '90d': { label: '90 days', orders: 497, delivered: 441, revenue: 22950, profit: 8120, series: [96, 118, 131, 142, 160, 171, 188] }
} as const;
export type Period = keyof typeof ANALYTICS;
