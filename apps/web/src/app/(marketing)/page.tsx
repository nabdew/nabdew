import { SmoothScrollProvider } from '@/features/landing/components/motion/SmoothScrollProvider';
import { Navbar } from '@/features/landing/components/landing/Navbar';
import { Hero } from '@/features/landing/components/landing/Hero';
import { Transformation } from '@/features/landing/components/landing/Transformation';
import { ScrollStory } from '@/features/landing/components/landing/ScrollStory';
import { FeaturesBento } from '@/features/landing/components/landing/FeaturesBento';
import { StoreShowcase } from '@/features/landing/components/landing/StoreShowcase';
import { LivePlayground } from '@/features/landing/components/landing/LivePlayground';
import { FAQSection } from '@/features/landing/components/landing/FAQ';
import { FinalCTA } from '@/features/landing/components/landing/FinalCTA';
import { Footer } from '@/features/landing/components/landing/Footer';

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'Nabdew',
  url: 'https://nabdew.com',
  logo: 'https://nabdew.com/brand/logo-primary.svg',
  slogan: 'Great things start small.'
};

/**
 * Server-rendered landing shell. Each section is its own client island; the narrative order is
 * Idea → Store → First order → Delivery → Growth, closing on the call to begin.
 */
export default function Page() {
  return (
    <SmoothScrollProvider>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <Navbar />
      <main id="main">
        <Hero />
        <Transformation />
        <ScrollStory />
        <FeaturesBento />
        <StoreShowcase />
        <LivePlayground />
        <FAQSection />
        <FinalCTA />
      </main>
      <Footer />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
    </SmoothScrollProvider>
  );
}
