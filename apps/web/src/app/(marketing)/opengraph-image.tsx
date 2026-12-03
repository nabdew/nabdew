import { ImageResponse } from 'next/og';

export const alt = 'Nabdew — Great things start small.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: '#123D32', color: '#F7F8F0', padding: 80, fontFamily: 'sans-serif' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <svg width="84" height="64" viewBox="0 0 84 64">
            <path d="M8 56V33C8 18 18 8 32 8C46 8 56 18 56 32V56H42V32C42 26 38 22 32 22C26 22 22 26 22 32V56Z" fill="#F7F8F0" />
            <path d="M65 1L68 9L76 12L68 15L65 23L62 15L54 12L62 9Z" fill="#D5F45B" />
          </svg>
          <span style={{ fontSize: 44, fontWeight: 700, letterSpacing: -1 }}>nabdew</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <span style={{ fontSize: 96, fontWeight: 800, letterSpacing: -4, lineHeight: 1 }}>Great things</span>
          <span style={{ fontSize: 96, fontWeight: 800, letterSpacing: -4, lineHeight: 1, color: '#D5F45B' }}>start small.</span>
        </div>
        <span style={{ fontSize: 30, color: '#DDE9DD' }}>Your store, your orders and every delivery — in one place.</span>
      </div>
    ),
    size
  );
}
