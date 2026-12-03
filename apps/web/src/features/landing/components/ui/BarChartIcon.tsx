/** Tiny decorative bar sparkline used inside compact previews. */
export function BarChartIcon({ values = [4, 7, 5, 9, 8, 12, 10] }: { values?: number[] }) {
  const max = Math.max(...values);
  return (
    <svg viewBox="0 0 70 30" className="bar-spark" aria-hidden="true" focusable="false">
      {values.map((v, i) => {
        const h = (v / max) * 26;
        return <rect key={i} x={i * 10 + 1} y={30 - h} width="7" height={h} rx="2" className={i === values.length - 2 ? 'on' : ''} />;
      })}
    </svg>
  );
}
