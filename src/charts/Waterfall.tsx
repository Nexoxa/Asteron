import { useMemo } from 'react';
import type { ChartProps } from '../lib/types';
import { pivot } from '../lib/agg';
import { fmt, linTicks, niceMax } from '../lib/scale';
import { ChartWrap, Hint, markProps } from './primitives';

export default function Waterfall({ rows, spec, marked, onMark, width, height }: ChartProps) {
  const xName = spec.x;
  const valueName = spec.y;
  const agg = spec.agg ?? 'sum';

  const bars = useMemo(() => {
    if (!xName || !valueName) return [];
    const p = pivot(rows, xName, undefined, valueName, agg);
    const items = p.rowKeys.map((k) => ({ label: k, value: p.rowTotals[k] ?? 0 })).sort((a, b) => b.value - a.value);
    let acc = 0;
    const out = items.map((it) => {
      const start = acc;
      acc += it.value;
      return { ...it, start, end: acc };
    });
    return out;
  }, [rows, xName, valueName, agg]);

  if (!xName || !valueName) return <Hint text="Choose a category (X) and a measure (Y)." />;

  const margins = { l: 62, r: 18, t: 16, b: 58 };
  const pw = Math.max(40, width - margins.l - margins.r);
  const ph = Math.max(40, height - margins.t - margins.b);
  const maxV = niceMax(Math.max(1, ...bars.map((b) => Math.max(b.start, b.end))));
  const minV = Math.min(0, ...bars.map((b) => Math.min(b.start, b.end)));
  const Y = (v: number) => margins.t + ph - ((v - minV) / (maxV - minV || 1)) * ph;
  const band = pw / Math.max(1, bars.length + 1);
  const bw = band * 0.62;
  const ticks = linTicks(minV, maxV, 5);
  const total = bars.length ? bars[bars.length - 1].end : 0;

  return (
    <ChartWrap>
      <svg width={width} height={height} className="chart-svg">
        <rect x={margins.l} y={margins.t} width={pw} height={ph} fill="#fcfcfd" stroke="#e1e4e9" />
        {ticks.map((t) => (
          <g key={t}>
            <line x1={margins.l} x2={margins.l + pw} y1={Y(t)} y2={Y(t)} stroke="#eceef2" />
            <text x={margins.l - 8} y={Y(t) + 3} textAnchor="end" fontSize={10} fill="#5a626d">{fmt(t, { compact: true })}</text>
          </g>
        ))}
        <line x1={margins.l} x2={margins.l + pw} y1={Y(0)} y2={Y(0)} stroke="#aeb5be" />
        {bars.map((b, i) => {
          const x = margins.l + band * i + (band - bw) / 2;
          const top = Y(Math.max(b.start, b.end));
          const h = Math.max(1, Math.abs(Y(b.start) - Y(b.end)));
          const pos = b.value >= 0;
          const ids = rows.filter((r) => String(r[xName]) === b.label).map((r) => Number(r.__id));
          const isMarked = ids.some((id) => marked.has(id));
          return (
            <g key={b.label} style={{ cursor: 'pointer' }} {...markProps(`${b.label}: ${fmt(b.value)}`, (additive) => onMark(ids, additive))} onClick={(event) => onMark(ids, event.shiftKey || event.ctrlKey || event.metaKey)}>
              <title>{`${b.label}: ${fmt(b.value)}\ncumulative ${fmt(b.end)}`}</title>
              <rect x={x} y={top} width={bw} height={h} fill={pos ? '#2ba3ae' : '#e0473c'} fillOpacity={isMarked ? 1 : 0.85}
                stroke={isMarked ? '#1c2430' : 'none'} strokeWidth={1.2} />
              {i < bars.length - 1 && (
                <line x1={x + bw} x2={margins.l + band * (i + 1) + (band - bw) / 2} y1={Y(b.end)} y2={Y(b.end)} stroke="#8d949e" strokeDasharray="3 2" />
              )}
              <text x={x + bw / 2} y={top - 4} textAnchor="middle" fontSize={8.8} fill="#46505b">{fmt(b.value, { compact: true })}</text>
              <text x={x + bw / 2} y={margins.t + ph + 14} textAnchor="end" fontSize={9.5} fill="#46505b"
                transform={`rotate(-32, ${x + bw / 2}, ${margins.t + ph + 14})`}>
                {b.label.length > 13 ? b.label.slice(0, 12) + '…' : b.label}
              </text>
            </g>
          );
        })}
        <g>
          <rect x={margins.l + band * bars.length + (band - bw) / 2} y={Y(total)} width={bw} height={Math.max(1, Y(0) - Y(total))} fill="#1c2430" opacity={0.82} />
          <text x={margins.l + band * bars.length + band / 2} y={Y(total) - 4} textAnchor="middle" fontSize={8.8} fill="#1c2430" style={{ fontWeight: 600 }}>Total {fmt(total, { compact: true })}</text>
          <text x={margins.l + band * bars.length + band / 2} y={margins.t + ph + 14} textAnchor="middle" fontSize={9.5} fill="#1c2430">Total</text>
        </g>
        <text transform={`translate(12,${margins.t + ph / 2}) rotate(-90)`} textAnchor="middle" fontSize={10.5} fill="#46505b">{valueName}</text>
      </svg>
    </ChartWrap>
  );
}
