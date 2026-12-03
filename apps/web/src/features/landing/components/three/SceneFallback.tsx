/** Static, CSS-only stand-in for the WebGL sculpture (no WebGL, low-power devices, or before load). */
export function SceneFallback({ variant = 'hero' }: { variant?: 'hero' | 'closing' }) {
  return (
    <div className={`scene-fallback scene-fallback--${variant}`} aria-hidden="true">
      <span className="sf-ring sf-ring--a" />
      <span className="sf-ring sf-ring--b" />
      <span className="sf-glow" />
      <img src="/brand/symbol-primary.svg" alt="" width={84} height={64} className="sf-symbol" />
    </div>
  );
}
