'use client';
import { useState } from 'react';
import { Reveal } from '../motion/Reveal';
import { Plus } from '../ui/icons';

const FAQ = [
  {
    q: 'Do I need technical skills?',
    a: 'No. Nabdew is designed around a guided setup: name your store, add products and prices, and share your link. The live demo above shows the same flow.'
  },
  {
    q: 'Can my customers pay cash on delivery?',
    a: 'Yes — cash on delivery is at the heart of the merchant workflow. Payment is collected by you and your delivery partner, and Nabdew helps you follow each order until it is delivered.'
  },
  {
    q: 'Can I keep selling on Instagram, Facebook, TikTok and WhatsApp?',
    a: 'Absolutely. Your store link goes in your bio, posts, stories and chats. Customers order from the storefront instead of sending a DM for every price.'
  },
  {
    q: 'Which delivery companies will Nabdew work with?',
    a: 'Delivery integrations are planned. The specific partners and automatic tracking availability will be confirmed before launch — until then, statuses can be updated from your dashboard.'
  },
  {
    q: 'Is Nabdew available now?',
    a: 'Nabdew is in an early product preview. You can explore everything in the live demo today; merchant onboarding and pricing have not been announced yet.'
  },
  {
    q: 'Are the stores on this page real customers?',
    a: 'No. The stores, names, orders and figures on this page are illustrative examples created to show what Nabdew can do.'
  }
];

export function FAQSection() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section id="faq" className="faq section" aria-labelledby="faq-title">
      <div className="wrap faq-grid">
        <div className="faq-head">
          <Reveal className="section-kicker">
            <span className="kicker-num">06</span>
            <span>Good to know</span>
          </Reveal>
          <Reveal as="h2" id="faq-title" className="display">
            Questions? <em>We get it.</em>
          </Reveal>
        </div>
        <Reveal className="faq-list" stagger={0.06}>
          {FAQ.map((item, i) => {
            const expanded = open === i;
            return (
              <div className={`faq-item ${expanded ? 'is-open' : ''}`} key={item.q}>
                <h3>
                  <button type="button" id={`faq-q-${i}`} aria-expanded={expanded} aria-controls={`faq-a-${i}`} onClick={() => setOpen(expanded ? null : i)}>
                    <span>{item.q}</span>
                    <span className="faq-icon" aria-hidden="true">
                      <Plus size={18} />
                    </span>
                  </button>
                </h3>
                <div className="faq-panel" id={`faq-a-${i}`} role="region" aria-labelledby={`faq-q-${i}`} inert={!expanded}>
                  <div>
                    <p>{item.a}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </Reveal>
      </div>
    </section>
  );
}
