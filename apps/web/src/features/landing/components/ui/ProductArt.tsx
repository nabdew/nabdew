import type { ReactElement } from 'react';
import type { ProductKind } from '../../lib/demo-data';

/**
 * Original, code-drawn product illustrations (no third-party imagery, so no licensing questions).
 * Each kind is a small flat still-life on a soft backdrop.
 */
const ART: Record<ProductKind, ReactElement> = {
  tote: (
    <>
      <path d="M34 40h52l6 46H28z" fill="#DDBE8E" />
      <path d="M33 52h54M32 61h56M31 79h58" stroke="#B89462" strokeWidth="1.2" opacity=".55" />
      <path d="M46 46V34c0-18 28-18 28 0v12" fill="none" stroke="#9A7A4E" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M30 70h60" stroke="#C96A47" strokeWidth="5" />
    </>
  ),
  cup: (
    <>
      <path d="M82 46c20-8 22 24 0 20" fill="none" stroke="#B9826A" strokeWidth="7" />
      <path d="M36 40h48l-5 42c-12 8-26 8-38 0Z" fill="#C9957C" />
      <ellipse cx="60" cy="40" rx="24" ry="7" fill="#EBCFBF" />
      <ellipse cx="60" cy="40" rx="19" ry="4.4" fill="#5A3B2D" />
      <path d="M40 58h40" stroke="#2455A2" strokeWidth="3" opacity=".7" />
    </>
  ),
  fouta: (
    <>
      <path d="M26 34h68v48H26z" fill="#F1EDE2" />
      {[0, 1, 2, 3, 4].map(i => (
        <rect key={i} x={26} y={38 + i * 9} width={68} height={3.5} fill={i % 2 ? '#123D32' : '#C96A47'} opacity=".85" />
      ))}
      {[...Array(9)].map((_, i) => (
        <path key={i} d={`M${29 + i * 8} 82v7`} stroke="#B9AF97" strokeWidth="2" />
      ))}
    </>
  ),
  soap: (
    <>
      <rect x="28" y="56" width="40" height="26" rx="8" fill="#C9D3A0" />
      <rect x="52" y="44" width="40" height="26" rx="8" fill="#E8E3C4" />
      <text x="72" y="61" fontSize="9" fontWeight="700" textAnchor="middle" fill="#6E7B2F">ZIT</text>
      <circle cx="40" cy="48" r="4" fill="#fff" opacity=".7" />
      <circle cx="33" cy="42" r="2.5" fill="#fff" opacity=".6" />
    </>
  ),
  candle: (
    <>
      <rect x="40" y="44" width="40" height="40" rx="6" fill="#F3EEE3" stroke="#D8CDB7" />
      <rect x="40" y="58" width="40" height="12" fill="#123D32" />
      <text x="60" y="67" fontSize="6.5" fontWeight="700" textAnchor="middle" fill="#D5F45B">JASMIN</text>
      <path d="M60 44v-6" stroke="#3E3328" strokeWidth="1.6" />
      <path d="M60 24c5 6 4 12 0 14-4-2-5-8 0-14Z" fill="#F2B84B" />
    </>
  ),
  bracelet: (
    <>
      <ellipse cx="60" cy="62" rx="28" ry="18" fill="none" stroke="#B9BEC0" strokeWidth="6" />
      <ellipse cx="60" cy="62" rx="28" ry="18" fill="none" stroke="#E9ECEC" strokeWidth="2" />
      <path d="M53 70c0-8 2-12 7-12s7 4 7 12c0 4-14 4-14 0Z" fill="#D9B56A" />
      <circle cx="60" cy="68" r="1.8" fill="#123D32" />
    </>
  ),
  bowl: (
    <>
      <path d="M26 54h68c-2 18-16 28-34 28S28 72 26 54Z" fill="#2455A2" />
      <ellipse cx="60" cy="54" rx="34" ry="8" fill="#F4F0E6" />
      <path d="M36 64c8 6 40 6 48 0" stroke="#F2C14E" strokeWidth="3" fill="none" />
      <circle cx="60" cy="72" r="3" fill="#F4F0E6" />
    </>
  ),
  serum: (
    <>
      <rect x="47" y="44" width="26" height="40" rx="7" fill="#C9A86A" opacity=".85" />
      <rect x="51" y="34" width="18" height="11" rx="2" fill="#2C3317" />
      <rect x="55" y="22" width="10" height="13" rx="5" fill="#6E7B2F" />
      <rect x="51" y="58" width="18" height="14" rx="2" fill="#FFFFF4" />
    </>
  ),
  lamp: (
    <>
      <path d="M42 34h36l8 22H34z" fill="#D9B56A" />
      <path d="M44 40h32M40 48h40" stroke="#9C7A36" strokeWidth="1.5" strokeDasharray="2 3" />
      <path d="M60 56v22" stroke="#9C7A36" strokeWidth="3" />
      <ellipse cx="60" cy="82" rx="14" ry="4" fill="#9C7A36" />
    </>
  ),
  cushion: (
    <>
      <path d="M30 42c10 4 50 4 60 0 4 14 4 26 0 40-10-4-50-4-60 0-4-14-4-26 0-40Z" fill="#DDE9DD" />
      <path d="M60 46l8 16-8 16-8-16Z" fill="none" stroke="#123D32" strokeWidth="2.5" />
      <circle cx="60" cy="62" r="3" fill="#C96A47" />
    </>
  ),
  earbuds: (
    <>
      <rect x="34" y="48" width="52" height="34" rx="17" fill="#F2F4EF" />
      <path d="M34 62h52" stroke="#C9CEC4" />
      <circle cx="49" cy="44" r="8" fill="#FFFFFF" stroke="#C9CEC4" />
      <circle cx="71" cy="44" r="8" fill="#FFFFFF" stroke="#C9CEC4" />
      <circle cx="60" cy="72" r="2" fill="#D5F45B" />
    </>
  ),
  case: (
    <>
      <rect x="44" y="24" width="34" height="62" rx="9" fill="#D5F45B" />
      <rect x="48" y="28" width="12" height="16" rx="4" fill="#142821" />
      <circle cx="54" cy="33" r="2.4" fill="#3A4D45" />
      <circle cx="54" cy="40" r="2.4" fill="#3A4D45" />
    </>
  ),
  dress: (
    <>
      <path d="M50 26h20l-2 14 16 44H36l16-44Z" fill="#E7B79C" />
      <path d="M52 40h16" stroke="#C96A47" strokeWidth="3" />
      <path d="M42 70c10 3 26 3 36 0" stroke="#D49C80" strokeWidth="1.5" fill="none" />
      <path d="M54 26c2 6 10 6 12 0" fill="none" stroke="#C88E72" strokeWidth="1.5" />
    </>
  ),
  earrings: (
    <>
      <path d="M44 30v10M76 30v10" stroke="#D9B56A" strokeWidth="2" />
      <circle cx="44" cy="58" r="15" fill="none" stroke="#D9B56A" strokeWidth="4" />
      <circle cx="76" cy="58" r="15" fill="none" stroke="#D9B56A" strokeWidth="4" />
      <circle cx="44" cy="73" r="3" fill="#C96A47" />
      <circle cx="76" cy="73" r="3" fill="#C96A47" />
    </>
  )
};

export function ProductArt({ kind, tone = '#EFEFE3', className = '' }: { kind: ProductKind; tone?: string; className?: string }) {
  return (
    <svg viewBox="0 0 120 100" className={`product-art ${className}`.trim()} aria-hidden="true" focusable="false">
      <rect width="120" height="100" style={{ fill: tone }} />
      <ellipse cx="60" cy="88" rx="34" ry="4.5" fill="#142821" opacity=".1" />
      {ART[kind]}
    </svg>
  );
}
