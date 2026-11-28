import { useMemo } from 'react';
import type { ChartProps } from '../lib/types';
import { aggValue } from '../lib/agg';
import { fmt } from '../lib/scale';
import { Hint } from './primitives';

export default function Gauge({ rows, spec, width, height }: ChartProps) {
  const measure = spec.y;
  const agg = spec.agg ?? 'avg';
  const value = useMemo(() => (measure ? aggValue(rows, measure, agg) : 0), [rows, measure, agg]);
  if (!measure) return <Hint text="Choose a measure (Y) to render the gauge." />;

  const abs = Math.abs(value);
  const isFraction = abs > 0 && abs <= 1;
  const max = isFraction ? 1 : abs <= 100 ? 100 : Math.ceil(abs / 100) * 100;
  const t = Math.max(0, Math.min(1, value / max));
  const shown = isFraction
    ? `${(value * 100).toFixed(1)}%`
    : fmt(value, { compact: abs >= 10000, digits: abs < 10 ? 2 : 0 });
  const cx = Math.min(width / 2, 190);
  const cy = Math.min(height - 26, 130);
  const R = Math.min(cx - 18, cy - 22);
  const a0 = Math.PI;
  const a1 = Math.PI * 2;
  const pt = (ang: number, r: number) => [cx + r * Math.cos(ang), cy + r * Math.sin(ang)];
  const band = (from: number, to: number, color: string) => {
    const s = a0 + (a1 - a0) * from;
    const e = a0 + (a1 - a0) * to;
    const [x0, y0] = pt(s, R);
    const [x1, y1] = pt(e, R);
    const [xi1, yi1] = pt(e, R * 0.72);
    const [xi0, yi0] = pt(s, R * 0.72);
    return <path d={`M${x0},${y0} A${R},${R} 0 0 1 ${x1},${y1} L${xi1},${yi1} A${R * 0.72},${R * 0.72} 0 0 0 ${xi0},${yi0} Z`} fill={color} />;
  };
  const needleAngle = a0 + (a1 - a0) * t;
  const [nx, ny] = pt(needleAngle, R * 0.88);

  return (
    <div className="gauge-wrap" style={{ width, height }}>
      <svg width={width} height={height}>
        {band(0, 0.4, '#e0473c')}
        {band(0.4, 0.7, '#e2b41b')}
        {band(0.7, 1, '#7cc242')}
        <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="#1c2430" strokeWidth={4} strokeLinecap="round" />
        <circle cx={cx} cy={cy} r={7} fill="#1c2430" />
        <text x={cx} y={cy - 44} textAnchor="middle" fontSize={22} style={{ fontWeight: 600 }} fill="#20252c">
          {shown}
        </text>
        <text x={cx} y={cy - 26} textAnchor="middle" fontSize={10} fill="#6a737e">
          {`${agg.toUpperCase()}(${measure})`}
        </text>
        <text x={cx - R} y={cy + 16} textAnchor="middle" fontSize={9} fill="#7a838f">0</text>
        <text x={cx + R} y={cy + 16} textAnchor="middle" fontSize={9} fill="#7a838f">{isFraction ? '100%' : fmt(max, { compact: true })}</text>
      </svg>
    </div>
  );
}
