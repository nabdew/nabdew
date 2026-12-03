'use client';
import Link from 'next/link';
import { startDemo } from '../../lib/demo-events';
import { BrandScene } from '../three/BrandScene';
import { MagneticButton } from '../motion/MagneticButton';
import { Reveal } from '../motion/Reveal';
import SplitText from '../react-bits/SplitText';
import { ArrowRight } from '../ui/icons';

export function FinalCTA() {
  return (
    <section className="final" aria-labelledby="final-title">
      <BrandScene variant="closing" />
      <div className="wrap final-inner">
        <Reveal className="section-kicker section-kicker--light">
          <span className="kicker-num">07</span>
          <span>Your first step</span>
        </Reveal>
        <h2 id="final-title" className="final-title">
          <SplitText text="Every great business starts somewhere." tag="span" splitType="words" effect="rise" delay={60} duration={0.9} threshold={0.2} textAlign="left" className="final-line" />
          <span className="final-yalla">
            Yalla, <em>Nabdew.</em>
          </span>
        </h2>
        <Reveal as="p" className="final-ar" lang="ar-TN" dir="rtl">
          يلا نبداو
        </Reveal>
        <Reveal className="final-ctas" stagger={0.08}>
          <MagneticButton strength={3} padding={90}>
            <Link href="/register" className="btn btn--lime btn--xl">
              Create your store <ArrowRight size={20} aria-hidden="true" />
            </Link>
          </MagneticButton>
          <a href="#demo" className="btn btn--ghost-light btn--lg" onClick={() => startDemo('orders', 'final-demo')}>
            Explore the demo
          </a>
        </Reveal>
        <p className="final-note">Create your account in seconds — or explore the live demo first.</p>
      </div>
    </section>
  );
}
