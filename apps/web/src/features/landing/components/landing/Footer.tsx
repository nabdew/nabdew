import Link from 'next/link';
import { NAV_LINKS } from './nav-links';

export function Footer() {
  return (
    <footer className="footer">
      <div className="wrap footer-grid">
        <div className="footer-brand">
          <a href="#top" aria-label="Nabdew — back to top">
            <img src="/brand/logo-primary.svg" alt="Nabdew" width={132} height={27} className="logo" />
          </a>
          <p>Great things start small.</p>
          <p className="footer-ar">
            <span lang="ar-TN" dir="rtl">
              نبداو
            </span>{' '}
            — Let’s begin.
          </p>
        </div>
        <nav aria-label="Footer" className="footer-nav">
          <ul>
            {NAV_LINKS.map(l => (
              <li key={l.id}>
                <a href={`#${l.id}`}>{l.label}</a>
              </li>
            ))}
            <li>
              <Link href="/login">Sign in</Link>
            </li>
            <li>
              <Link href="/register">Create account</Link>
            </li>
          </ul>
        </nav>
        <div className="footer-meta">
          <p>Built in Tunisia for social sellers.</p>
          <p className="footer-fine">Demo stores, names, orders and figures on this page are illustrative. Merchant onboarding and pricing have not been announced.</p>
          <p className="footer-fine">© 2026 Nabdew · nabdew.com</p>
        </div>
      </div>
    </footer>
  );
}
