import '@/features/landing/landing.css';

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return <div className="landing-root">{children}</div>;
}
