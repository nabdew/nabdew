import type { Metadata, Viewport } from 'next';
import { Inter, Noto_Sans_Arabic } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const arabic = Noto_Sans_Arabic({
  subsets: ['arabic'],
  weight: ['400', '500', '700'],
  variable: '--font-arabic',
  display: 'swap',
  preload: false
});

const title = 'Nabdew — Great things start small';
const description =
  'Nabdew helps Tunisian businesses selling on Instagram, Facebook, TikTok and WhatsApp create an online store, manage orders with cash on delivery and track every delivery.';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'https://nabdew.com'),
  title: { default: title, template: '%s · Nabdew' },
  description,
  applicationName: 'Nabdew',
  keywords: [
    'Nabdew',
    'online store Tunisia',
    'e-commerce Tunisie',
    'cash on delivery',
    'social commerce',
    'Instagram shop',
    'order management',
    'delivery tracking'
  ],
  openGraph: {
    type: 'website',
    url: '/',
    siteName: 'Nabdew',
    title,
    description:
      'Turn your passion into a business. Create your store, manage your orders and track every delivery — in one place.',
    locale: 'en_US'
  },
  twitter: {
    card: 'summary_large_image',
    title,
    description: 'Turn your passion into a business with Nabdew.'
  },
  robots: { index: true, follow: true }
};

export const viewport: Viewport = {
  themeColor: '#123D32',
  colorScheme: 'light',
  width: 'device-width',
  initialScale: 1
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${arabic.variable}`}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <head>
        {/* Marks JS-capable browsers before first paint so entrance states never flash. */}
        <script
          dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js')" }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
